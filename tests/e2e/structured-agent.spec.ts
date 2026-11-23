import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
test('结构化接口追问、真实计时、单工具与会话隔离', async ({ page, browser }) => {
  test.setTimeout(90000);
  await new Promise((resolve) => setTimeout(resolve, 11000));
  const email = 'structured-' + randomUUID() + '@example.com';
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const headers = { Origin: 'http://127.0.0.1:3100' };
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:3100' });
  try {
    expect(
      (
        await page.request.post('/api/auth/sign-up/email', {
          headers,
          data: { name: '结构化验收', email, password: 'Structured-test-2026!' },
        })
      ).ok(),
    ).toBe(true);
    const ask = (message: string, conversationId?: string) =>
      page.request.post('/api/agent', { headers, data: { message, conversationId } });
    const missing = await ask('开始专注');
    expect((await missing.json()).missing_slots).toEqual(['duration']);
    const conversation = missing.headers()['x-conversation-id'];
    const userId = (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id;
    expect(
      (await db.query('SELECT count(*) FROM "FocusSession" WHERE "userId"=$1', [userId])).rows[0]
        .count,
    ).toBe('0');
    const start = await ask('开始专注25分钟', conversation);
    expect(start.ok()).toBe(true);
    const result = await start.json();
    expect(result.tool_to_call).toBe('pomodoro_control');
    expect(result.reply_message).toContain('计时');
    const timer = (await db.query('SELECT * FROM "FocusSession" WHERE "userId"=$1', [userId]))
      .rows[0];
    expect(timer.mode).toBe('focus');
    expect(timer.targetSeconds).toBe(1500);
    expect(
      (
        await db.query(
          'SELECT count(*) FROM "ToolExecution" t JOIN "AgentRun" r ON t."runId"=r.id WHERE r."userId"=$1',
          [userId],
        )
      ).rows[0].count,
    ).toBe('1');
    expect((await (await ask('暂停', conversation)).json()).reply_message).toContain('暂停');
    const resumed = await ask('继续专注', conversation);
    expect(resumed.ok()).toBe(true);
    expect(
      (await db.query('SELECT "pausedAt" FROM "FocusSession" WHERE id=$1', [timer.id])).rows[0]
        .pausedAt,
    ).toBeNull();
    expect((await (await ask('看看还有多久', conversation)).json()).reply_message).toContain(
      '剩余',
    );
    expect((await (await ask('结束计时', conversation)).json()).reply_message).toContain('结束');
    expect(
      (await db.query('SELECT status FROM "FocusSession" WHERE id=$1', [timer.id])).rows[0].status,
    ).toBe('completed');
    await ask('以后专注30分钟', conversation);
    await ask('以后专注30分钟', conversation);
    const saved = await db.query('SELECT content FROM "UserMemory" WHERE "userId"=$1', [userId]);
    expect(saved.rows.filter((row) => row.content === '专注时长偏好：30分钟')).toHaveLength(1);
    const oldRule = await ask('老规矩开始专注', conversation);
    expect(oldRule.ok()).toBe(true);
    const next = (
      await db.query(
        'SELECT "targetSeconds" FROM "FocusSession" WHERE "userId"=$1 AND "endedAt" IS NULL',
        [userId],
      )
    ).rows[0];
    expect(next.targetSeconds).toBe(1800);
    expect(
      (
        await other.request.post('/api/agent', {
          headers,
          data: { message: '暂停', conversationId: conversation },
        })
      ).status(),
    ).toBe(401);
  } finally {
    await other.close();
    await db.query('DELETE FROM users WHERE email=$1', [email]);
    await db.end();
  }
});
