import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
test.beforeEach(async () => {
  await new Promise((r) => setTimeout(r, 11000));
});
test('文件解析、同名替换与任务租约恢复', async ({ page }) => {
  test.setTimeout(90000);
  const email = `files-${randomUUID()}@example.com`;
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const headers = { Origin: 'http://127.0.0.1:3100' };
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
          data: { name: '文件用户', email, password: 'Files-test-2026!' },
        })
      ).ok(),
    ).toBe(true);
    const user = (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id;
    for (const ext of ['pdf', 'docx']) {
      const response = await page.request.post('/api/knowledge', {
        headers,
        multipart: {
          file: {
            name: `learning.${ext}`,
            mimeType:
              ext === 'pdf'
                ? 'application/pdf'
                : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            buffer: readFileSync(`tests/fixtures/learning.${ext}`),
          },
        },
      });
      expect(response.status(), await response.text()).toBe(200);
    }
    const first = await page.request.post('/api/knowledge', {
      headers,
      data: { title: '重复资料', content: '第一版的学习内容，React 使用组件。' },
    });
    expect(first.ok()).toBe(true);
    const second = await page.request.post('/api/knowledge', {
      headers,
      data: { title: '重复资料', content: '第二版已经替换，React 组件管理状态。' },
    });
    expect(second.ok()).toBe(true);
    drain();
    const documents = await (await page.request.get('/api/knowledge')).json();
    expect(documents).toHaveLength(3);
    expect(documents.every((d: { status: string }) => d.status === 'ready')).toBe(true);
    expect(documents.find((d: { title: string }) => d.title === '重复资料').content).toContain(
      '第二版',
    );
    const key = `recover:${randomUUID()}`;
    await db.query(
      'INSERT INTO "Job" (id,"userId",key,kind,payload,status,attempts,"leaseUntil") VALUES ($1,$2,$3,$4,$5,$6,1,NOW()-INTERVAL ' +
        "'1 minute'" +
        ')',
      [randomUUID(), user, key, 'review', JSON.stringify({ period: '2026-01-01' }), 'running'],
    );
    drain();
    expect((await db.query('SELECT status FROM "Job" WHERE key=$1', [key])).rows[0].status).toBe(
      'completed',
    );
    const exhausted = `exhausted:${randomUUID()}`;
    await db.query(
      'INSERT INTO "Job" (id,"userId",key,kind,payload,status,attempts,"leaseUntil") VALUES ($1,$2,$3,$4,$5,$6,4,NOW()-INTERVAL ' +
        "'1 minute'" +
        ')',
      [
        randomUUID(),
        user,
        exhausted,
        'review',
        JSON.stringify({ period: '2026-01-01' }),
        'running',
      ],
    );
    drain();
    expect(
      (await db.query('SELECT status FROM "Job" WHERE key=$1', [exhausted])).rows[0].status,
    ).toBe('failed');
    const week = await page.request.post('/api/workbench', {
      headers,
      data: { action: 'review', weekly: true },
    });
    expect(week.ok()).toBe(true);
    drain();
    expect(
      (await (await page.request.get('/api/workbench')).json()).notifications.some(
        (n: { title: string }) => n.title === '本周学习周报',
      ),
    ).toBe(true);
  } finally {
    await db.query('DELETE FROM users WHERE email=$1', [email]);
    await db.end();
  }
});
