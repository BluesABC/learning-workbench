import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
test('群聊普通消息不触发，明确求助生成单份助理回复', async ({ page }) => {
  test.setTimeout(90000);
  await new Promise((resolve) => setTimeout(resolve, 11000));
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const email = 'group-agent-' + randomUUID() + '@example.com';
  const headers = { Origin: 'http://127.0.0.1:3100' };
  try {
    expect(
      (
        await page.request.post('/api/auth/sign-up/email', {
          headers,
          data: { name: '群聊验收', email, password: 'Group-agent-test-2026!' },
        })
      ).ok(),
    ).toBe(true);
    const userId = (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id;
    await page.goto('/chat');
    await expect(page.getByText('已连接', { exact: true })).toBeVisible();
    await page.getByLabel('聊天消息', { exact: true }).fill('今天大家学习顺利吗');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect
      .poll(
        async () =>
          (await db.query('SELECT count(*) FROM "ChatMessage" WHERE "userId"=$1', [userId])).rows[0]
            .count,
      )
      .toBe('1');
    expect(
      (
        await db.query('SELECT count(*) FROM "Job" WHERE "userId"=$1 AND kind=$2', [
          userId,
          'chat-agent',
        ])
      ).rows[0].count,
    ).toBe('0');
    await page.getByLabel('聊天消息', { exact: true }).fill('@小知 你好');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect
      .poll(
        async () =>
          (
            await db.query('SELECT count(*) FROM "Job" WHERE "userId"=$1 AND kind=$2', [
              userId,
              'chat-agent',
            ])
          ).rows[0].count,
      )
      .toBe('1');
    execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'tests/support/drain.ts'], {
      env: { ...process.env, TEST_JOB_EMAIL: email },
      timeout: 60000,
    });
    await expect(page.getByText('小知：这是结构化测试回复。', { exact: true })).toBeVisible({ timeout: 15000 });
    const messages = (await (await page.request.get('/api/chat/messages')).json()).messages;
    expect(messages.some((m: { user: { id: string } }) => m.user.id === 'learning-assistant')).toBe(
      true,
    );
    expect(
      (
        await db.query(
          'SELECT count(*) FROM "ChatMessage" WHERE "userId"=$1 AND "clientId" LIKE $2',
          [userId, 'assistant:%'],
        )
      ).rows[0].count,
    ).toBe('1');
  } finally {
    await db.query('DELETE FROM users WHERE email=$1', [email]);
    await db.end();
  }
});
