import { z } from 'zod';

export const agentDecision = z
  .object({
    intent: z.enum(['pomodoro', 'plan', 'chat']),
    slots: z.object({
      action: z.enum(['start', 'pause', 'stop', 'query']),
      duration: z
        .string()
        .regex(/^(?:[1-9]\d{0,3})$/)
        .refine((value) => Number(value) <= 1440)
        .optional(),
      plan_content: z.string().max(12000).optional(),
    }),
    missing_slots: z.array(z.enum(['mode', 'duration', 'goal', 'available_time', 'level'])).max(5),
    tool_to_call: z.enum(['pomodoro_control', 'plan_manager']).nullable(),
    reply_message: z.string().max(6000),
  })
  .strict()
  .superRefine((decision, context) => {
    const expected =
      decision.intent === 'pomodoro'
        ? 'pomodoro_control'
        : decision.intent === 'plan'
          ? 'plan_manager'
          : null;
    if (
      decision.tool_to_call &&
      (decision.tool_to_call !== expected || decision.missing_slots.length)
    ) {
      context.addIssue({ code: 'custom', message: '工具必须符合意图，槽位缺失时不得执行' });
    }
    if (
      decision.intent !== 'chat' &&
      !decision.missing_slots.length &&
      decision.tool_to_call !== expected
    ) {
      context.addIssue({ code: 'custom', message: '完整的计时或计划请求必须通过对应工具执行' });
    }
    const allowedMissing =
      decision.intent === 'pomodoro'
        ? ['mode', 'duration']
        : decision.intent === 'plan'
          ? ['goal', 'available_time', 'level']
          : [];
    if (decision.missing_slots.some((slot) => !allowedMissing.includes(slot))) {
      context.addIssue({ code: 'custom', message: '缺失槽位必须属于当前意图' });
    }
    if (decision.missing_slots.length > 1) {
      context.addIssue({ code: 'custom', message: '一次只追问一个槽位' });
    }
  });
export type AgentDecision = z.infer<typeof agentDecision>;

export function shouldRespondInGroup(message: string, assistantName: string) {
  const mention = '@' + assistantName;
  let index = message.indexOf(mention);
  while (index >= 0) {
    const next = message[index + mention.length];
    if (!next || /[\s，,：:。！？!?]/.test(next)) return true;
    index = message.indexOf(mention, index + mention.length);
  }
  return /(?:助理|助手|AI)[，,：:\s]*(?:请|帮我|能否|可以|怎么|如何)/i.test(message);
}

type RoutedTool = (decision: AgentDecision) => Promise<{ reply: string; error?: string }>;
export async function executeDecision(
  input: unknown,
  tools: { pomodoro_control: RoutedTool; plan_manager: RoutedTool },
): Promise<AgentDecision> {
  const decision = agentDecision.parse(input);
  if (!decision.tool_to_call) return decision;
  try {
    // The dispatcher selects exactly one callback. The model cannot execute a second tool.
    const result = await tools[decision.tool_to_call](decision);
    return {
      ...decision,
      reply_message: result.error
        ? '操作未完成：' + result.error + '。请检查当前状态后重试。'
        : result.reply,
    };
  } catch {
    return {
      ...decision,
      reply_message: '操作暂时未能完成。请先查看当前计时或计划状态，再决定是否重试。',
    };
  }
}
