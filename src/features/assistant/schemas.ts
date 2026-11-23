import { z } from 'zod';
export const legacyPlanProposal = z.object({
  title: z.string().trim().min(1).max(120),
  tasks: z.array(z.string().trim().min(1).max(160)).min(1).max(40),
});
export const planProposal = z.object({
  title: z.string().trim().min(1).max(120),
  startOn: z.iso.date(),
  endOn: z.iso.date(),
  dailyMinutes: z.number().int().min(1).max(1440),
  restWeekdays: z.array(z.number().int().min(1).max(7)).max(6),
  assumptions: z.array(z.string().trim().min(1).max(160)).max(6),
  tasks: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        phase: z.string().trim().min(1).max(80),
        dueOn: z.iso.date(),
        minutes: z.number().int().min(1).max(1440),
        doneWhen: z.string().trim().min(1).max(200),
      }),
    )
    .min(1)
    .max(40),
});
export type ScheduledPlan = z.infer<typeof planProposal>;

export function scheduleError(plan: ScheduledPlan, earliest?: string) {
  if (plan.startOn > plan.endOn || (earliest && plan.startOn < earliest))
    return '计划开始或截止日期无效';
  const totals = new Map<string, number>();
  for (const task of plan.tasks) {
    const weekday = new Date(task.dueOn + 'T00:00:00Z').getUTCDay() || 7;
    if (task.dueOn < plan.startOn || task.dueOn > plan.endOn)
      return `任务日期 ${task.dueOn} 超出计划周期`;
    if (plan.restWeekdays.includes(weekday)) return `任务日期 ${task.dueOn} 是休息日`;
    const total = (totals.get(task.dueOn) ?? 0) + task.minutes;
    if (total > plan.dailyMinutes)
      return `${task.dueOn} 的任务超过每日 ${plan.dailyMinutes} 分钟预算`;
    totals.set(task.dueOn, total);
  }
}

export const documentProposal = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  title: z.string().trim().min(1).max(120),
  content: z.string().max(200000),
});
export const memoryInput = z.object({ content: z.string().trim().min(1).max(1000) });
