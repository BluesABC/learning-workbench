import { test, expect } from '@playwright/test';
import {
  agentDecision,
  shouldRespondInGroup,
  executeDecision,
} from '../../src/features/assistant/routing';
test('结构化路由拒绝错用工具和带缺失槽位的操作', () => {
  const decision = {
    intent: 'pomodoro',
    slots: { action: 'start', duration: '25' },
    missing_slots: [],
    tool_to_call: 'pomodoro_control',
    reply_message: '开始专注',
  };
  expect(agentDecision.safeParse(decision).success).toBe(true);
  expect(agentDecision.safeParse({ ...decision, tool_to_call: 'plan_manager' }).success).toBe(
    false,
  );
  expect(agentDecision.safeParse({ ...decision, missing_slots: ['duration'] }).success).toBe(false);
  expect(
    agentDecision.safeParse({ ...decision, slots: { action: 'start', duration: '0' } }).success,
  ).toBe(false);
});
test('群聊只响应明确提及或向助手求助', () => {
  expect(shouldRespondInGroup('今天大家吃什么', '小知')).toBe(false);
  expect(shouldRespondInGroup('@小知 帮我开始专注', '小知')).toBe(true);
  expect(shouldRespondInGroup('助手，帮我制定计划', '小知')).toBe(true);
});

test('一次只执行对应工具，回复使用真实工具结果', async () => {
  let calls = 0;
  const tools = {
    pomodoro_control: async () => {
      calls++;
      return { reply: '已暂停当前计时' };
    },
    plan_manager: async () => {
      throw new Error('错误路由');
    },
  };
  const decision = {
    intent: 'pomodoro',
    slots: { action: 'pause' },
    missing_slots: [],
    tool_to_call: 'pomodoro_control',
    reply_message: '模型声称完成',
  };
  const result = await executeDecision(decision, tools);
  expect(calls).toBe(1);
  expect(result.reply_message).toBe('已暂停当前计时');
  const failed = await executeDecision(decision, {
    ...tools,
    pomodoro_control: async () => ({ reply: '', error: '计时不存在' }),
  });
  expect(failed.reply_message).toContain('操作未完成');
  expect(failed.reply_message).toContain('计时不存在');
});
