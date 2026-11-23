import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
test.beforeEach(async () => {
  await new Promise((r) => setTimeout(r, 11000));
});
test('文档自动保存、历史恢复、并发冲突与权限隔离', async ({ page, browser }) => {
  test.setTimeout(90000);
  const email = `docs-${randomUUID()}@example.com`;
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:3100' });
  try {
    const signup = await page.request.post('/api/auth/sign-up/email', {
      headers: { Origin: 'http://127.0.0.1:3100' },
      data: { name: '笔记用户', email, password: 'Document-test-2026!' },
    });
    expect(signup.ok()).toBe(true);
    await page.goto('/documents');
    await page.getByRole('button', { name: '新建文档', exact: true }).click();
    await expect(page).toHaveURL(/\/documents\/[^/]+$/);
    const id = page.url().split('/').at(-1)!;
    const title = page.getByLabel('文档标题');
    const editor = page.getByLabel('Markdown 正文');
    await title.fill('学习笔记');
    await editor.fill(
      '# 第一章\n\n**重点**\n\n- 阅读\n- 练习\n\n<script>window.injected=true</script>',
    );
    await expect(page.getByRole('status')).toContainText('已保存');
    await expect(
      page.getByRole('region', { name: 'Markdown 预览' }).getByRole('heading', { name: '第一章' }),
    ).toBeVisible();
    expect(await page.evaluate(() => 'injected' in window)).toBe(false);
    await page.reload();
    await expect(editor).toHaveValue(/第一章/);
    await expect(title).toHaveValue('学习笔记');
    const original = await (await page.request.get(`/api/documents/${id}`)).json();
    await editor.fill('# 第二章');
    await expect(page.getByRole('status')).toContainText('已保存');
    await page.getByRole('button', { name: '版本历史', exact: true }).click();
    const history = page.getByRole('region', { name: '版本历史' });
    await history
      .locator('summary')
      .filter({ hasText: `版本 ${original.version} ·` })
      .click();
    await history
      .getByRole('button', { name: `恢复版本 ${original.version} 到编辑区`, exact: true })
      .click();
    await expect(page.getByRole('status')).toContainText('已保存');
    await expect(editor).toHaveValue(/第一章/);
    const baseline = await (await page.request.get(`/api/documents/${id}`)).json();
    const patch = (data: unknown) =>
      page.request.patch(`/api/documents/${id}`, {
        headers: { Origin: 'http://127.0.0.1:3100' },
        data,
      });
    const winners = await Promise.all([
      patch({ title: '外部修改', content: '远端内容', version: baseline.version }),
      patch({ title: '另一修改', content: '另一远端', version: baseline.version }),
    ]);
    expect(winners.map((r) => r.status()).sort()).toEqual([200, 409]);
    await editor.fill('本地未覆盖的草稿');
    await expect(page.getByRole('status')).toContainText('版本冲突');
    await expect(editor).toHaveValue('本地未覆盖的草稿');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出 Markdown' }).click();
    expect((await download).suggestedFilename()).toMatch(/\.md$/);
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: '采用服务器最新版本' }).click();
    await expect(page.getByRole('status')).toContainText('已保存');
    await page.route(`**/api/documents/${id}`, (route) =>
      route.request().method() === 'PATCH' ? route.abort() : route.continue(),
    );
    await editor.fill('失败后保留');
    await expect(page.getByRole('status')).toContainText('保存失败');
    await expect(editor).toHaveValue('失败后保留');
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('navigation').getByRole('link', { name: '学习资料', exact: true }).click();
    await expect(page).toHaveURL(new RegExp('/documents/' + id + '$'));
    await expect(editor).toHaveValue('失败后保留');
    await page.unroute(`**/api/documents/${id}`);
    await page.getByRole('button', { name: '立即保存' }).click();
    await expect(page.getByRole('status')).toContainText('已保存');
    const outsider = await db.query(
      'INSERT INTO users(id,name,email,"updatedAt") VALUES ($1,$2,$3,NOW()) RETURNING id',
      [randomUUID(), '他人', `other-${randomUUID()}@example.com`],
    );
    const foreignId = randomUUID();
    await db.query(
      'INSERT INTO documents(id,"userId",title,content,"updatedAt") VALUES ($1,$2,$3,$4,NOW())',
      [foreignId, outsider.rows[0].id, '他人文档', '私密'],
    );
    try {
      expect((await page.request.get(`/api/documents/${foreignId}`)).status()).toBe(404);
      expect((await page.request.get(`/api/documents/${foreignId}/revisions`)).status()).toBe(404);
      expect(
        (
          await page.request.patch(`/api/documents/${foreignId}`, {
            headers: { Origin: 'http://127.0.0.1:3100' },
            data: { title: '越权', content: '覆盖', version: 1 },
          })
        ).status(),
      ).toBe(404);
    } finally {
      await db.query('DELETE FROM users WHERE id=$1', [outsider.rows[0].id]);
    }
    expect((await other.request.get(`/api/documents/${id}/revisions`)).status()).toBe(401);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    await other.close();
    await db.query('DELETE FROM users WHERE email=$1', [email]);
    await db.end();
  }
});
