import { z } from 'zod';
import { db } from '@/lib/db/runtime';
import { mutate } from '@/features/learning/service';
import { planProposal, scheduleError } from './schemas';

export const planManagerInput = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'),
    goal: z.string().trim().min(1).max(1000),
    availableTime: z.string().trim().min(1).max(200),
    level: z.string().trim().min(1).max(200),
    plan: planProposal,
  }),
  z.object({
    action: z.literal('query'),
    planId: z.string().optional(),
    page: z.number().int().min(1).max(1000).default(1),
  }),
  z.object({ action: z.literal('progress'), taskId: z.string().min(1), done: z.boolean() }),
]);
export async function planManager(
  userId: string,
  conversationId: string,
  date: string,
  raw: unknown,
) {
  const input = planManagerInput.parse(raw);
  if (input.action === 'progress') {
    await mutate(userId, { action: 'task', id: input.taskId, done: input.done });
    return { reply: input.done ? '这项任务已标记完成。' : '这项任务已恢复为未完成。' };
  }
  if (input.action === 'query') {
    if (!input.planId) {
      const plans = await db.plan.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (input.page - 1) * 20,
        take: 20,
        select: { id: true, title: true, status: true, _count: { select: { tasks: true } } },
      });
      const completed = await db.task.groupBy({
        by: ['planId'], where: { planId: { in: plans.map((plan) => plan.id) }, plan: { userId }, done: true },
        _count: { _all: true },
      });
      const doneCounts = new Map(completed.map((entry) => [entry.planId, entry._count._all]));
      return {
        reply: plans.length
          ? plans.map((plan) => plan.title + ' 已完成 ' + (doneCounts.get(plan.id) ?? 0) + ' / ' + plan._count.tasks + ' 项任务。').join('\n')
          : '当前没有学习计划。',
        plans,
        page: input.page,
      };
    }
    const plan = await db.plan.findFirst({
      where: { id: input.planId, userId },
      select: { id: true, title: true, status: true },
    });
    if (!plan) return { reply: '', error: '计划不存在或无权访问' };
    const where = { planId: plan.id, plan: { userId } };
    const [total, done, tasks] = await Promise.all([
      db.task.count({ where }),
      db.task.count({ where: { ...where, done: true } }),
      db.task.findMany({
        where,
        skip: (input.page - 1) * 20,
        take: 20,
        orderBy: { id: 'asc' },
        select: { id: true, title: true, dueOn: true, done: true },
      }),
    ]);
    return {
      reply:
        '该计划已完成 ' +
        done +
        ' / ' +
        total +
        ' 项任务。\n' +
        tasks.map((task) => (task.done ? '✓ ' : '○ ') + task.title).join('\n'),
      plan,
      total,
      done,
      tasks,
      hasMore: input.page * 20 < total,
    };
  }
  const error = scheduleError(input.plan, date);
  if (error) return { reply: '', error };
  const proposal = await db.$transaction(async (tx) => {
    const owned = await tx.conversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true },
    });
    if (!owned) throw new Error('Conversation not found');
    await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id=${conversationId} AND "userId"=${userId} FOR UPDATE`;
    await tx.proposal.updateMany({
      where: {
        userId,
        kind: 'plan',
        status: 'pending',
        payload: { path: ['conversationId'], equals: conversationId },
      },
      data: { status: 'superseded' },
    });
    return tx.proposal.create({
      data: {
        userId,
        kind: 'plan',
        payload: {
          ...input.plan,
          conversationId,
          goal: input.goal,
          availableTime: input.availableTime,
          level: input.level,
        },
      },
      select: { id: true },
    });
  });
  return { reply: '学习计划草案已生成，请预览后确认保存。', proposalId: proposal.id };
}
