import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
const origin = 'http://127.0.0.1:3100';
const headers = { Origin: origin };
test.beforeEach(async () => {
  await new Promise((r) => setTimeout(r, 11000));
});
test('双人聊天室、引用、断线重连、持久化与鉴权', async ({ page, browser }) => {
  const other = await browser.newContext({ baseURL: origin });
  const peer = await other.newPage();
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const suffix = randomUUID();
  const emails = [`chat-a-${suffix}@example.com`, `chat-b-${suffix}@example.com`];
  try {
    for (const [index, context] of [page.context(), other].entries()) {
      const r = await context.request.post('/api/auth/sign-up/email', {
        headers,
        data: {
          name: index ? '同行乙' : '同行甲',
          email: emails[index],
          password: 'Chat-test-2026!',
        },
      });
      expect(r.ok()).toBe(true);
    }
    await Promise.all([page.goto('/chat'), peer.goto('/chat')]);
    await expect(page.getByText('已连接', { exact: true })).toBeVisible();
    await expect(peer.getByText('已连接', { exact: true })).toBeVisible();
    const content = `今天学习 WebSocket ${suffix}`;
    await page.getByLabel('聊天消息', { exact: true }).fill(content);
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(peer.locator('.chat-bubble').filter({ hasText: content })).toHaveCount(1);
    await peer.getByRole('button', { name: '回复 同行甲 的消息' }).last().click();
    await peer.getByLabel('聊天消息', { exact: true }).fill('一起加油');
    await peer.getByRole('button', { name: '发送', exact: true }).click();
    await expect(page.locator('.chat-quote').filter({ hasText: content })).toBeVisible();
    await page.reload();
    await expect(page.locator('.chat-bubble').filter({ hasText: '一起加油' })).toBeVisible();
    await other.setOffline(true);
    await expect(peer.getByText('连接中', { exact: true })).toBeVisible();
    await other.setOffline(false);
    await expect(peer.getByText('已连接', { exact: true })).toBeVisible({ timeout: 20000 });
    const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
    const clientId = randomUUID();
    const ws = new WebSocket(origin.replace('http', 'ws') + '/ws', {
      headers: { Origin: origin, Cookie: cookie },
    });
    const received: unknown[] = [];
    ws.on('message', (raw) => received.push(JSON.parse(raw.toString())));
    await new Promise<void>((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });
    const message = JSON.stringify({ type: 'message', clientId, content: '重复请求只保存一次' });
    ws.send(message);
    ws.send(message);
    await expect
      .poll(() => received.filter((v) => (v as { type: string }).type === 'message').length)
      .toBeGreaterThanOrEqual(2);
    expect(
      (
        await db.query('SELECT count(*)::int AS n FROM "ChatMessage" WHERE "clientId"=$1', [
          clientId,
        ])
      ).rows[0].n,
    ).toBe(1);
    ws.send(JSON.stringify({ type: 'message', clientId: randomUUID(), content: 'x'.repeat(2001) }));
    await expect
      .poll(() => received.filter((v) => (v as { type: string }).type === 'error').length)
      .toBeGreaterThan(0);
    for (let i = 0; i < 9; i++)
      ws.send(
        JSON.stringify({ type: 'message', clientId: randomUUID(), content: '频率检查 ' + i }),
      );
    await expect
      .poll(() => received.some((v) => (v as { error?: string }).error?.includes('较频繁')))
      .toBe(true);
    for (const [candidate, status] of [
      [{ Origin: 'https://wrong.example', Cookie: cookie }, 403],
      [{ Origin: origin }, 401],
    ] as const) {
      const code = await new Promise<number>((resolve, reject) => {
        const socket = new WebSocket(origin.replace('http', 'ws') + '/ws', { headers: candidate });
        socket.once('unexpected-response', (_req, res) => {
          resolve(res.statusCode!);
          res.resume();
          socket.terminate();
        });
        socket.on('error', () => {});
        socket.once('open', () => {
          socket.close();
          reject(Error('意外允许连接'));
        });
      });
      expect(code).toBe(status);
    }
    const user = (await db.query('SELECT id FROM users WHERE email=$1', [emails[0]])).rows[0];
    await db.query(
      `UPDATE "ChatMessage" SET "createdAt"=NOW()-INTERVAL '1 day' WHERE "userId"=$1`,
      [user.id],
    );
    for (let i = 0; i < 60; i++)
      await db.query(
        `INSERT INTO "ChatMessage"(id,"userId","clientId",content,"createdAt") VALUES($1,$2,$3,$4,NOW()-INTERVAL '1 hour')`,
        [randomUUID(), user.id, randomUUID(), '历史 ' + i],
      );
    const first = await (await page.request.get('/api/chat/messages')).json();
    expect(first.messages).toHaveLength(50);
    expect(first.nextCursor).toBeTruthy();
    const second = await (
      await page.request.get('/api/chat/messages?cursor=' + first.nextCursor)
    ).json();
    expect(second.messages.length).toBeGreaterThanOrEqual(10);
    expect(
      first.messages.some((m: { id: string }) =>
        second.messages.some((n: { id: string }) => n.id === m.id),
      ),
    ).toBe(false);
    const closed = new Promise<number>((resolve) => ws.once('close', (code) => resolve(code)));
    await db.query('DELETE FROM sessions WHERE "userId"=$1', [user.id]);
    ws.send(JSON.stringify({ type: 'message', clientId: randomUUID(), content: '已注销会话' }));
    expect(await closed).toBe(1008);
    expect(await peer.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    await other.close();
    await db.query('DELETE FROM users WHERE email=ANY($1)', [emails]);
    await db.end();
  }
});
test('Markdown 计划预览、编辑确认、幂等、归属和原文保留', async ({ page, browser }) => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const email = `import-${randomUUID()}@example.com`;
  const otherEmail = `other-${randomUUID()}@example.com`;
  const other = await browser.newContext({ baseURL: origin });
  try {
    expect(
      (
        await page.request.post('/api/auth/sign-up/email', {
          headers,
          data: { name: '计划导入者', email, password: 'Import-test-2026!' },
        })
      ).ok(),
    ).toBe(true);
    const markdown =
      '# 四周学习计划\n\n## 任务\n- [ ] 阅读第一章 2026-11-10\n- [x] 安装开发工具\n\n```md\n- [ ] 代码中的假任务\n```\n\n## 资料\n- 官方文档\n';
    await page.goto('/plans');
    const transfer = await page.evaluateHandle(() => {
      const data = new DataTransfer();
      data.items.add(
        new File(
          ['# 嵌套任务计划\n## 任务\n### 阅读\n- 第一章\n### 实践\n- 小练习\n## 资料\n- 参考链接'],
          'nested.md',
          { type: 'text/markdown' },
        ),
      );
      return data;
    });
    await page.locator('.import-dropzone').dispatchEvent('drop', { dataTransfer: transfer });
    await expect(page.getByLabel('导入计划名称')).toHaveValue('嵌套任务计划');
    await expect(page.getByLabel('导入任务 1 标题')).toHaveValue('第一章');
    await expect(page.getByLabel('导入任务 2 标题')).toHaveValue('小练习');
    await expect(page.getByLabel('导入任务 3 标题')).toHaveCount(0);
    await page.getByRole('button', { name: '关闭导入预览' }).click();
    await transfer.dispose();
    await page.getByLabel('上传 Markdown 学习计划').setInputFiles({
      name: '学习计划.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from(markdown),
    });
    await expect(page.getByLabel('导入计划名称')).toHaveValue('四周学习计划');
    await expect(page.getByLabel('导入任务 2 已完成')).toBeChecked();
    await expect(page.getByLabel('导入任务 3 标题')).toHaveCount(0);
    expect((await (await page.request.get('/api/learning')).json()).plans).toHaveLength(0);
    await page.getByLabel('导入计划名称').fill('我的四周计划');
    await page.getByLabel('导入任务 1 标题').fill('阅读并整理第一章');
    await page.getByRole('button', { name: '确认导入学习计划' }).click();
    await expect(page).toHaveURL(/\/plans\/[^/]+$/);
    await expect(page.getByRole('heading', { name: '我的四周计划' })).toBeVisible();
    const plan = (await (await page.request.get('/api/learning')).json()).plans[0];
    expect(plan.tasks).toHaveLength(2);
    expect(plan.tasks.find((t: { done: boolean }) => t.done)).toBeTruthy();
    expect(plan.markdown).toBe(markdown);
    expect(await (await page.request.get(`/api/plans/${plan.id}/document`)).text()).toBe(markdown);
    const preview = await (
      await page.request.post('/api/plans/import', {
        headers,
        multipart: {
          file: { name: 'again.md', mimeType: 'text/markdown', buffer: Buffer.from(markdown) },
        },
      })
    ).json();
    const body = { id: preview.id, title: preview.title, tasks: preview.tasks };
    const results = await Promise.all([
      page.request.patch('/api/plans/import', { headers, data: body }),
      page.request.patch('/api/plans/import', { headers, data: body }),
    ]);
    expect(results.every((r) => r.ok())).toBe(true);
    expect((await results[0].json()).id).toBe((await results[1].json()).id);
    expect((await other.request.patch('/api/plans/import', { headers, data: body })).status()).toBe(
      401,
    );
    expect(
      (
        await other.request.post('/api/auth/sign-up/email', {
          headers,
          data: { name: '其他用户', email: otherEmail, password: 'Import-test-2026!' },
        })
      ).ok(),
    ).toBe(true);
    expect((await other.request.patch('/api/plans/import', { headers, data: body })).status()).toBe(
      404,
    );
    expect((await other.request.get(`/api/plans/${plan.id}/document`)).status()).toBe(404);
    expect(
      (
        await page.request.post('/api/plans/import', {
          headers,
          multipart: {
            file: { name: 'bad.exe', mimeType: 'text/plain', buffer: Buffer.from(markdown) },
          },
        })
      ).status(),
    ).toBe(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    await other.close();
    await db.query('DELETE FROM users WHERE email=ANY($1)', [[email, otherEmail]]);
    await db.end();
  }
});
