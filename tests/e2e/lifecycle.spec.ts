import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
test.beforeEach(async () => {
  await new Promise((r) => setTimeout(r, 11000));
});
test('计划维护、任务排期、专注暂停恢复与取消', async ({ page }) => {
  const email = `lifecycle-${randomUUID()}@example.com`;
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const headers = { Origin: 'http://127.0.0.1:3100' };
  try {
    expect(
      (
        await page.request.post('/api/auth/sign-up/email', {
          headers,
          data: { name: '学习维护', email, password: 'Lifecycle-test-2026!' },
        })
      ).ok(),
    ).toBe(true);
    const post = (data: unknown) => page.request.post('/api/learning', { headers, data });
    const plan = await post({ action: 'plan', title: '可维护计划', tasks: ['第一项'] });
    const initial = await plan.json();
    const p = initial.plans[0];
    expect(
      (
        await post({
          action: 'planEdit',
          id: p.id,
          title: '改名计划',
          description: '计划说明',
          status: 'archived',
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await post({
          action: 'taskEdit',
          id: p.tasks[0].id,
          title: '排期任务',
          priority: 'high',
          dueOn: '2026-11-10',
        })
      ).ok(),
    ).toBe(true);
    let reads = 0;
    await page.route('**/api/learning', (route) => {
      if (route.request().method() === 'GET' && reads++ === 0) return route.abort();
      return route.continue();
    });
    await page.goto('/plans');
    await expect(page.getByRole('heading', { name: '改名计划 · 已归档' })).toHaveCount(0);
    await expect(page.getByLabel('显示归档计划')).toBeVisible();
    expect(reads).toBe(0);
    await page.unroute('**/api/learning');
    await page.getByLabel('显示归档计划').check();
    await expect(page.getByRole('heading', { name: '改名计划 · 已归档' })).toBeVisible();
    const starts = await Promise.all([post({ action: 'start' }), post({ action: 'start' })]);
    const active = (await starts[0].json()).focus.find(
      (f: { endedAt: string | null }) => !f.endedAt,
    );
    expect(
      (await starts[1].json()).focus.filter((f: { endedAt: string | null }) => !f.endedAt),
    ).toHaveLength(1);
    await db.query(
      'UPDATE "FocusSession" SET "startedAt"=NOW()-INTERVAL ' + "'121 seconds'" + ' WHERE id=$1',
      [active.id],
    );
    await post({ action: 'pause', id: active.id });
    const paused = (
      await db.query('SELECT seconds,"pausedAt" FROM "FocusSession" WHERE id=$1', [active.id])
    ).rows[0];
    expect(paused.seconds).toBeGreaterThanOrEqual(120);
    expect(paused.pausedAt).toBeTruthy();
    await page.goto('/today');
    await expect(page.locator('.focus-orb')).toContainText('已暂停');
    await page.getByRole('button', { name: '展开专注' }).click();
    const overlay = page.getByRole('dialog', { name: '专注时间' });
    await expect(overlay).toBeVisible();
    await expect(page).toHaveURL(/\/today$/);
    expect(
      await overlay.getByRole('timer').evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
    ).toBeGreaterThanOrEqual(64);
    await overlay.getByRole('button', { name: '继续专注' }).click();
    await expect(overlay.locator('.focus-orb')).toContainText('已专注');
    await overlay.getByRole('button', { name: '收起专注' }).click();
    await expect(overlay).toHaveCount(0);
    await expect(page.locator('.focus-orb')).toContainText('已专注');
    expect((await post({ action: 'finish', id: active.id })).ok()).toBe(true);
    const after = await (await page.request.get('/api/learning')).json();
    expect(after.focus[0].seconds).toBeGreaterThanOrEqual(120);
    const next = await (await post({ action: 'start' })).json();
    const nextId = next.focus.find((f: { endedAt: string | null }) => !f.endedAt).id;
    await post({ action: 'cancel', id: nextId });
    const final = await (await page.request.get('/api/learning')).json();
    expect(final.focus[0].status).toBe('cancelled');
    expect(final.focus[0].seconds).toBe(0);
    await page.reload();
    await page.route('**/api/learning', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fetch();
        await route.abort();
      } else await route.continue();
    });
    await page.getByRole('button', { name: '开始专注', exact: true }).click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: '暂停', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0);
    await page.getByRole('dialog').press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.unroute('**/api/learning');
    await page.reload();
    await expect(page.getByRole('button', { name: '暂停', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    await db.query('DELETE FROM users WHERE email=$1', [email]);
    await db.end();
  }
});
