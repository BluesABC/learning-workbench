import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
test('计划逐项追问且确认前只创建草案', async ({ page }) => {
  await new Promise((resolve) => setTimeout(resolve, 11000));
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const email = 'planning-' + randomUUID() + '@example.com';
  const headers = { Origin: 'http://127.0.0.1:3100' };
  try {
    expect(
      (
        await page.request.post('/api/auth/sign-up/email', {
          headers,
          data: { name: '计划验收', email, password: 'Planning-test-2026!' },
        })
      ).ok(),
    ).toBe(true);
    let conversationId: string | undefined;
    for (const [message, missing] of [
      ['帮我制定学习计划', 'goal'],
      ['目标是学习Python', 'available_time'],
      ['每天30分钟', 'level'],
    ]) {
      const response = await page.request.post('/api/agent', {
        headers,
        data: { message, conversationId },
      });
      expect(response.ok()).toBe(true);
      conversationId = response.headers()['x-conversation-id'];
      const result = await response.json();
      expect(result.missing_slots).toEqual([missing]);
      expect(result.tool_to_call).toBeNull();
    }
    const userId = (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id;
    expect(
      (await db.query('SELECT count(*) FROM "Proposal" WHERE "userId"=$1', [userId])).rows[0].count,
    ).toBe('0');
    const created = await page.request.post('/api/agent', {
      headers,
      data: { message: '我是零基础', conversationId },
    });
    expect((await created.json()).tool_to_call).toBe('plan_manager');
    expect(
      (await db.query('SELECT count(*) FROM "Proposal" WHERE "userId"=$1', [userId])).rows[0].count,
    ).toBe('1');
    expect(
      (await db.query('SELECT count(*) FROM "Plan" WHERE "userId"=$1', [userId])).rows[0].count,
    ).toBe('0');
  } finally {
    await db.query('DELETE FROM users WHERE email=$1', [email]);
    await db.end();
  }
});
