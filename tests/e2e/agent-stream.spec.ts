import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { partialReply } from '../../src/features/assistant/reply-stream';
import { readSSE } from '../../src/lib/ai/sse';

test('流式解析支持中文、跨块转义，并隐藏未经执行的工具回复', async () => {
  const prefix =
    '{"intent":"chat","slots":{"action":"query"},"missing_slots":[],"tool_to_call":null,"reply_message":"';
  expect(partialReply(prefix + '你好')).toBe('你好');
  expect(partialReply(prefix + '第一行\\n第')).toBe('第一行\n第');
  expect(partialReply(prefix + '你好\\u4')).toBe('你好');
  expect(partialReply('{"reply_message":"不完整路由')).toBeNull();
  expect(
    partialReply(
      '{"intent":"pomodoro","slots":{"action":"start","duration":"25"},"missing_slots":[],"tool_to_call":"pomodoro_control","reply_message":"已开始',
    ),
  ).toBeNull();
  const bytes = new TextEncoder().encode('data: {"text":"你好"}\r\n\r\ndata: [DONE]\n\n');
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  const events = [];
  for await (const event of readSSE(new Response(stream))) events.push(event);
  expect(events).toEqual([{ text: '你好' }]);
});

test('聊天页面逐段显示回复，历史标题省略且正文颜色清晰', async ({ page }) => {
  test.setTimeout(60000);
  await new Promise((resolve) => setTimeout(resolve, 11000));
  const email = 'stream-' + randomUUID() + '@example.com';
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const signup = await page.request.post('/api/auth/sign-up/email', {
      headers: { Origin: 'http://127.0.0.1:3100' },
      data: { name: '流式验收', email, password: 'Streaming-test-2026!' },
    });
    expect(signup.ok()).toBe(true);
    await page.addInitScript(() => localStorage.setItem('learning-scene', 'rain'));
    await page.goto('/assistant');
    await page
      .getByLabel('消息', { exact: true })
      .fill('请做流式测试，详细介绍如何将学习目标分解为每日行动和复习任务');
    const response = page.waitForResponse(
      (r) => r.url().endsWith('/api/agent') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: '发送消息', exact: true }).click();
    expect((await response).headers()['content-type']).toContain('text/event-stream');
    const reply = page.getByRole('log').locator('.from-assistant .markdown-preview').last();
    await expect(reply).toContainText('先确定一个小目标');
    // The first real model deltas are visible while generation is still in flight.
    await expect(page.getByRole('button', { name: '正在处理…', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeEnabled();
    await expect(reply).toHaveText('先确定一个小目标，再分解为每天能完成的任务。'.repeat(25));
    const item = page
      .getByRole('complementary', { name: '历史聊天记录' })
      .locator('.agent-history-item');
    await expect(item).toHaveCount(1);
    expect(
      await item.evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.whiteSpace, s.textOverflow, el.scrollWidth > el.clientWidth];
      }),
    ).toEqual(['nowrap', 'ellipsis', true]);
    expect(await reply.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(247, 250, 255)');
    expect(await reply.locator('p').evaluate((el) => getComputedStyle(el).color)).toBe(
      'rgb(247, 250, 255)',
    );
    for (const scene of ['snow', 'paper']) {
      await page.evaluate((scene) => {
        document.documentElement.dataset.scene = scene;
      }, scene);
      expect(await reply.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(21, 44, 59)');
    }
    await page.evaluate(() => {
      document.documentElement.dataset.scene = 'rain';
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: `test-results/chat-stream-${test.info().project.name}.png`,
      fullPage: true,
    });
    const timerResponse = await page.request.post('/api/agent', {
      headers: { Origin: 'http://127.0.0.1:3100', Accept: 'text/event-stream' },
      data: { message: '开始专注25分钟' },
    });
    const events = (await timerResponse.text())
      .split('\n\n')
      .filter((frame) => frame.startsWith('data: '))
      .map((frame) => JSON.parse(frame.slice(6)));
    const done = events.find((event) => event.type === 'done');
    expect(done.decision.tool_to_call).toBe('pomodoro_control');
    expect(
      events
        .filter((event) => event.type === 'delta')
        .map((event) => event.text)
        .join(''),
    ).toBe(done.decision.reply_message);
    const user = (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id;
    expect(
      (await db.query('SELECT "targetSeconds" FROM "FocusSession" WHERE "userId"=$1', [user]))
        .rows[0].targetSeconds,
    ).toBe(1500);
    const failure = await page.request.post('/api/agent', {
      headers: { Origin: 'http://127.0.0.1:3100', Accept: 'text/event-stream' },
      data: { message: '模拟失败' },
    });
    const failureText = await failure.text();
    expect(failureText).toContain('"type":"error"');
    expect(failureText).not.toContain('"type":"done"');
  } finally {
    await db.query('DELETE FROM users WHERE email=$1', [email]);
    await db.end();
  }
});
