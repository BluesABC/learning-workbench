import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
test.beforeEach(async () => {
  await new Promise((r) => setTimeout(r, 11000));
});
test('AI工具草案确认、知识向量检索、记忆、后台复盘与额度', async ({ page, browser }) => {
  test.setTimeout(120000);
  const email = `release-${randomUUID()}@example.com`;
  const otherEmail = `other-release-${randomUUID()}@example.com`;
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:3100' });
  const headers = { Origin: 'http://127.0.0.1:3100' };
  const post = (data: unknown) => page.request.post('/api/workbench', { headers, data });
  const drain = () =>
    execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'tests/support/drain.ts'], {
      env: { ...process.env, TEST_JOB_EMAIL: email },
      timeout: 60000,
    });
  try {
    expect(
      (
        await page.request.post('/api/auth/sign-up/email', {
          headers,
          data: { name: '完整流程', email, password: 'Release-test-2026!' },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await other.request.post('/api/auth/sign-up/email', {
          headers,
          data: { name: '隔离用户', email: otherEmail, password: 'Release-test-2026!' },
        })
      ).ok(),
    ).toBe(true);
    const user = (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id;
    await page.goto('/assistant');
    await expect(page.getByRole('button', { name: '打开 AI 侧栏' })).toHaveCount(0);
    await page.getByText('计划生成工具', { exact: true }).click();
    await page.getByLabel('学习目标', { exact: true }).fill('零基础学习 Python 并完成数据分析练习');
    const request = page.waitForRequest(
      (r) => r.url().endsWith('/api/agent') && r.method() === 'POST',
    );
    await page.getByRole('button', { name: '生成学习计划', exact: true }).click();
    const question = (await request).postDataJSON().message;
    expect(question).toContain('零基础学习 Python');
    expect(question).toContain('14天');
    expect(question).toContain('30分钟');
    const proposals = page.getByRole('region', { name: '待确认草案' });
    await expect(proposals.getByText('一周学习计划', { exact: true })).toBeVisible();
    expect(
      Number(
        (await db.query('SELECT count(*) FROM "Plan" WHERE "userId"=$1', [user])).rows[0].count,
      ),
    ).toBe(0);
    const firstDraft = (await (await page.request.get('/api/workbench')).json()).proposals[0].id;
    const firstConversation = (await (await page.request.get('/api/workbench')).json())
      .conversations[0].id;
    const history = page.getByRole('complementary', { name: '历史聊天记录' });
    const conversationTitle = (await (await page.request.get('/api/workbench')).json())
      .conversations[0].title;
    await expect(
      history.getByRole('button', { name: conversationTitle, exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: '新对话', exact: true }).click();
    await expect(
      page.getByRole('log', { name: '学习助手对话' }).getByText('今天，从哪一步开始？'),
    ).toBeVisible();
    await history.getByRole('button', { name: conversationTitle, exact: true }).click();
    await expect(
      page.getByRole('log').getByText(/零基础学习 Python 并完成数据分析练习/),
    ).toBeVisible();
    await expect(
      history.getByRole('button', { name: conversationTitle, exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await page.getByText('计划生成工具', { exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: `test-results/agent-chat-${test.info().project.name}.png`,
      fullPage: true,
    });
    const clarify = await page.request.post('/api/assistant', {
      headers,
      data: { message: '我想学英语' },
    });
    expect(await clarify.text()).toBe('你主要想练口语、准备考试，还是阅读英文资料？');
    const invalid = await page.request.post('/api/assistant', {
      headers,
      data: { message: '制定计划并模拟超额', conversationId: firstConversation },
    });
    expect(await invalid.text()).toContain('任务超过每日预算');
    expect(
      (await (await page.request.get('/api/workbench')).json()).proposals.map(
        (p: { id: string }) => p.id,
      ),
    ).toEqual([firstDraft]);
    const revision = await page.request.post('/api/assistant', {
      headers,
      data: { message: '每天只有20分钟，请调整草案', conversationId: firstConversation },
    });
    expect(revision.ok()).toBe(true);
    await revision.text();
    await page.reload();
    await expect(proposals.getByText('调整后的学习计划', { exact: true })).toBeVisible();
    await expect(proposals.getByText(/共 18 分钟/)).toBeVisible();
    await expect(proposals.getByText('一周学习计划', { exact: true })).toHaveCount(0);
    expect((await post({ action: 'accept', id: firstDraft })).status()).toBe(409);
    expect(
      Number(
        (await db.query('SELECT count(*) FROM "Plan" WHERE "userId"=$1', [user])).rows[0].count,
      ),
    ).toBe(0);
    await proposals.getByRole('button', { name: '确认应用草案' }).click();
    await expect(proposals.getByText('没有待确认的修改。')).toBeVisible();
    expect(
      Number(
        (await db.query('SELECT count(*) FROM "Plan" WHERE "userId"=$1', [user])).rows[0].count,
      ),
    ).toBe(1);
    const records = await (await page.request.get('/api/workbench')).json();
    expect(records.runs[0].tools.some((t: { name: string }) => t.name === 'proposePlan')).toBe(
      true,
    );
    expect(records.runs[0].status).toBe('completed');
    const c = records.conversations[0].id;
    const savedPlan = (await db.query('SELECT id FROM "Plan" WHERE "userId"=$1', [user])).rows[0]
      .id;
    const details = await page.request.post('/api/assistant', {
      headers,
      data: { message: '读取计划ID:' + savedPlan, conversationId: c },
    });
    expect(details.ok()).toBe(true);
    await details.text();
    const detailRun = (await (await page.request.get('/api/workbench')).json()).runs[0];
    expect(
      detailRun.tools.some(
        (tool: { name: string; status: string }) =>
          tool.name === 'readPlan' && tool.status === 'completed',
      ),
    ).toBe(true);

    expect(
      (
        await other.request.post('/api/assistant', {
          headers,
          data: { message: '你好', conversationId: c },
        })
      ).status(),
    ).toBe(404);
    await page.getByLabel('新偏好').fill('我每天晚上学习半小时');
    await page.getByRole('button', { name: '保存偏好' }).click();
    await expect(page.getByLabel('已有偏好')).toHaveValue('我每天晚上学习半小时');
    await page.goto('/knowledge');
    await page.getByLabel('资料名称').fill('React 学习资料');
    await page
      .getByLabel('资料正文')
      .fill('React 组件通过 props 接收数据，通过 state 管理状态。学习组件需要先理解函数和 JSX。');
    await page.getByRole('button', { name: '导入资料', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'React 学习资料' })).toBeVisible();
    drain();
    await page.reload();
    await expect(page.getByText('处理状态：ready')).toBeVisible();
    await page.getByRole('textbox', { name: '检索问题' }).fill('React 组件');
    await page.getByRole('button', { name: '检索资料' }).click();
    await expect(page.getByRole('heading', { name: /向量检索/ })).toBeVisible();
    const rows = await (await page.request.get('/api/knowledge?query=React')).json();
    expect(rows[0].source).toBe('vector');
    expect(await (await other.request.get('/api/knowledge?query=React')).json()).toEqual([]);
    const doc = await (
      await page.request.post('/api/documents', {
        headers,
        data: { title: '原文', content: '旧正文' },
      })
    ).json();
    const p = randomUUID();
    await db.query('INSERT INTO "Proposal" (id,"userId",kind,payload) VALUES ($1,$2,$3,$4)', [
      p,
      user,
      'document',
      JSON.stringify({ id: doc.id, version: doc.version, title: '新文档', content: '新正文' }),
    ]);
    const accepted = await Promise.all([
      post({ action: 'accept', id: p }),
      post({ action: 'accept', id: p }),
    ]);
    expect(accepted.map((r) => r.status()).sort()).toEqual([200, 409]);
    expect((await (await page.request.get(`/api/documents/${doc.id}`)).json()).content).toBe(
      '新正文',
    );
    const reviews = await Promise.all([post({ action: 'review' }), post({ action: 'review' })]);
    expect(reviews.every((r) => r.ok())).toBe(true);
    drain();
    const after = await (await page.request.get('/api/workbench')).json();
    expect(after.notifications).toHaveLength(1);
    await page.goto('/notifications');
    await expect(page.getByRole('heading', { name: '学习复盘 · 未读' })).toBeVisible();
    await page.getByRole('button', { name: '标为已读' }).click();
    await expect(
      page.getByRole('heading', { name: '学习复盘', exact: true }).first(),
    ).toBeVisible();
    const backup = await page.request.post('/api/assistant', {
      headers,
      data: { message: '备用模型测试' },
    });
    await backup.text();
    expect((await (await page.request.get('/api/workbench')).json()).runs[0].model).toBe(
      'test-backup',
    );
    const failed = await page.request.post('/api/assistant', {
      headers,
      data: { message: '模拟失败' },
    });
    await failed.text();
    expect((await (await page.request.get('/api/workbench')).json()).runs[0].status).toBe('failed');
    await db.query(
      'INSERT INTO "AgentRun" (id,"userId",status,model,tokens) VALUES ($1,$2,$3,$4,$5)',
      [randomUUID(), user, 'completed', 'fixture', 100001],
    );
    expect(
      (
        await page.request.post('/api/assistant', { headers, data: { message: '额度测试' } })
      ).status(),
    ).toBe(429);
    const docId = (await (await page.request.get('/api/knowledge')).json())[0].id;
    await page.request.delete('/api/knowledge', { headers, data: { id: docId } });
    expect(await (await page.request.get('/api/knowledge?query=React')).json()).toEqual([]);
  } finally {
    await other.close();
    await db.query('DELETE FROM users WHERE email = ANY($1::text[])', [[email, otherEmail]]);
    await db.end();
  }
});
