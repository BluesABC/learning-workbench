import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
// 每个场景共用本机 IP，尊重 Better Auth 默认的 10 秒认证限流窗口。
test.beforeEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 11000));
});
test('注册、隔离、错误密码、退出与会话失效', async ({ page, browser }) => {
  const token = randomUUID();
  const email = `a-${token}@example.com`;
  const otherEmail = `b-${token}@example.com`;
  const password = 'Learning-test-2026!';
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:3100' });
  try {
    const anonymous = await other.request.get('/api/documents/not-found');
    expect(anonymous.status()).toBe(401);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole('link', { name: '创建账号' }).click();
    await page.getByLabel('昵称', { exact: true }).fill('学习者甲');
    await page.getByLabel('邮箱', { exact: true }).fill(email);
    await page.getByLabel('密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: '注册', exact: true }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByText(email, { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: '我的账号' })).toBeVisible();
    const owner = await db.query('SELECT id FROM users WHERE email=$1', [email]);
    const docId = randomUUID();
    await db.query(
      'INSERT INTO documents (id,"userId",title,content,"updatedAt") VALUES ($1,$2,$3,$4,NOW())',
      [docId, owner.rows[0].id, '私人资料', '仅甲可读'],
    );
    const own = await page.request.get(`/api/documents/${docId}`);
    expect(own.status()).toBe(200);
    expect((await own.json()).content).toBe('仅甲可读');
    const signup = await other.request.post('/api/auth/sign-up/email', {
      headers: { Origin: 'http://127.0.0.1:3100' },
      data: { name: '学习者乙', email: otherEmail, password },
    });
    expect(signup.ok()).toBe(true);
    expect((await other.request.get(`/api/documents/${docId}`)).status()).toBe(404);
    expect((await other.request.get('/api/documents/not-found')).status()).toBe(404);
    await other.request.post('/api/auth/sign-out', {
      headers: { Origin: 'http://127.0.0.1:3100' },
      data: {},
    });
    const duplicate = await other.request.post('/api/auth/sign-up/email', {
      headers: { Origin: 'http://127.0.0.1:3100' },
      data: { name: '重复', email, password },
    });
    expect(duplicate.ok()).toBe(false);
    const crossSite = await page.request.post('/api/auth/sign-out', {
      headers: { Origin: 'https://untrusted.example' },
      data: {},
    });
    expect(crossSite.status()).toBe(403);
    expect((await page.request.get(`/api/documents/${docId}`)).status()).toBe(200);
    await page.goto('/plans');
    await page.getByLabel('计划名称').fill('两周学习');
    await page.getByLabel('任务（每行一项）').fill('阅读一章\n完成练习'.replace('\\n', '\n'));
    await page.getByRole('button', { name: '保存计划' }).click();
    await expect(page.getByRole('heading', { name: '两周学习' })).toBeVisible();
    await page.getByRole('checkbox', { name: '阅读一章', exact: true }).click();
    await expect(page.getByRole('checkbox', { name: '阅读一章', exact: true })).toBeChecked();
    await page.reload();
    await expect(page.getByRole('checkbox', { name: '阅读一章', exact: true })).toBeChecked();
    const post = (data: unknown) =>
      page.request.post('/api/learning', { headers: { Origin: 'http://127.0.0.1:3100' }, data });
    const signs = await Promise.all([post({ action: 'checkin' }), post({ action: 'checkin' })]);
    expect(signs.every((r) => r.ok())).toBe(true);
    const start = await post({ action: 'start' });
    const state = await start.json();
    const active = state.focus.find((f: { endedAt: string | null }) => !f.endedAt);
    await db.query(
      'UPDATE "FocusSession" SET "startedAt"=NOW()-INTERVAL ' + "'121 seconds'" + ' WHERE id=$1',
      [active.id],
    );
    await Promise.all([
      post({ action: 'finish', id: active.id }),
      post({ action: 'finish', id: active.id }),
    ]);
    const record = await db.query('SELECT seconds FROM "FocusSession" WHERE id=$1', [active.id]);
    expect(record.rows[0].seconds).toBeGreaterThanOrEqual(120);
    expect(record.rows[0].seconds).toBeLessThan(130);
    const signCount = await db.query('SELECT count(*) FROM "DailyCheckin" WHERE "userId"=$1', [
      owner.rows[0].id,
    ]);
    expect(Number(signCount.rows[0].count)).toBe(1);
    await page.goto('/account');
    const stolenCookies = await page.context().cookies();
    await page.getByRole('button', { name: '退出登录' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.context().addCookies(stolenCookies);
    expect((await page.request.get(`/api/documents/${docId}`)).status()).toBe(401);
    await page.context().clearCookies();
    await page.getByLabel('邮箱', { exact: true }).fill(email);
    await page.getByLabel('密码', { exact: true }).fill('wrong-password-123');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: '登录失败' })).toBeVisible();
    await page.getByLabel('密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page).toHaveURL(/\/account$/);
    const hashes = await db.query('SELECT password FROM accounts WHERE "userId"=$1', [
      owner.rows[0].id,
    ]);
    expect(hashes.rows[0].password).not.toBe(password);
    await db.query(
      'UPDATE sessions SET "expiresAt"=NOW() - INTERVAL ' + "'1 day'" + ' WHERE "userId"=$1',
      [owner.rows[0].id],
    );
    expect((await page.request.get(`/api/documents/${docId}`)).status()).toBe(401);
  } finally {
    await other.close();
    await db.query('DELETE FROM users WHERE email = ANY($1::text[])', [[email, otherEmail]]);
    await db.end();
  }
});
