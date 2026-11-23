import { focusClock } from './focus-clock';
import { db as prisma } from '@/lib/db/runtime';
import { z } from 'zod';
export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
}
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v)
  .nullable();
const input = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('plan'),
    title: z.string().trim().min(1).max(120),
    tasks: z.array(z.string().trim().min(1).max(160)).min(1).max(40),
  }),
  z.object({
    action: z.literal('planEdit'),
    id: z.string(),
    title: z.string().trim().min(1).max(120),
    description: z.string().max(2000),
    status: z.enum(['active', 'archived']),
  }),
  z.object({ action: z.literal('task'), id: z.string(), done: z.boolean() }),
  z.object({
    action: z.literal('taskEdit'),
    id: z.string(),
    title: z.string().trim().min(1).max(160),
    priority: z.enum(['high', 'normal', 'low']),
    dueOn: date,
  }),
  z.object({ action: z.literal('checkin') }),
  z.object({
    action: z.literal('start'),
    mode: z.enum(['focus', 'break']).default('focus'),
    targetSeconds: z.number().int().min(60).max(86400).nullable().default(null),
  }),
  z.object({ action: z.literal('finish'), id: z.string() }),
  z.object({ action: z.literal('pause'), id: z.string() }),
  z.object({ action: z.literal('resume'), id: z.string() }),
  z.object({ action: z.literal('cancel'), id: z.string() }),
]);
export async function snapshot(userId: string) {
  const active = await prisma.focusSession.findFirst({ where: { userId, endedAt: null } });
  if (active && focusClock(active, Date.now()).expired)
    await mutate(userId, { action: 'finish', id: active.id });

  const [plans, checkins, focus] = await Promise.all([
    prisma.plan.findMany({
      where: { userId },
      include: { tasks: { orderBy: { id: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.dailyCheckin.findMany({ where: { userId } }),
    prisma.focusSession.findMany({ where: { userId }, orderBy: { startedAt: 'desc' } }),
  ]);
  const day = today();
  const trend = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.parse(day + 'T12:00:00+08:00') - (6 - i) * 86400000);
    const label = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(d);
    return {
      day: label,
      minutes: Math.floor(
        focus
          .filter(
            (f) =>
              f.mode === 'focus' &&
              f.endedAt &&
              new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(f.endedAt) ===
                label,
          )
          .reduce((s, f) => s + f.seconds, 0) / 60,
      ),
    };
  });
  return {
    serverNow: Date.now(),
    plans,
    checked: checkins.some((c) => c.day === day),
    checkinDays: checkins.map((c) => c.day),
    focus: focus.map((f) => ({
      ...f,
      startedAt: f.startedAt.toISOString(),
      endedAt: f.endedAt?.toISOString() ?? null,
      pausedAt: f.pausedAt?.toISOString() ?? null,
      segmentStartedAt: f.segmentStartedAt?.toISOString() ?? null,
    })),
    trend,
    day,
  };
}
export async function mutate(userId: string, body: unknown) {
  const v = input.parse(body);
  if (v.action === 'plan')
    return prisma.plan.create({
      data: { userId, title: v.title, tasks: { create: v.tasks.map((title) => ({ title })) } },
    });
  if (v.action === 'planEdit') {
    const result = await prisma.plan.updateMany({
      where: { id: v.id, userId },
      data: { title: v.title, description: v.description, status: v.status },
    });
    if (!result.count) throw Error('NOT_FOUND');
    return result;
  }
  if (v.action === 'task' || v.action === 'taskEdit') {
    const result = await prisma.task.updateMany({
      where: { id: v.id, plan: { userId } },
      data:
        v.action === 'task'
          ? { done: v.done, completedAt: v.done ? new Date() : null }
          : { title: v.title, priority: v.priority, dueOn: v.dueOn },
    });
    if (!result.count) throw Error('NOT_FOUND');
    return result;
  }
  if (v.action === 'checkin')
    return prisma.dailyCheckin.createMany({
      data: [{ userId, day: today() }],
      skipDuplicates: true,
    });
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
      if (v.action === 'start') {
        const active = await tx.focusSession.findFirst({ where: { userId, endedAt: null } });
        return (
          active ??
          tx.focusSession.create({ data: { userId, mode: v.mode, targetSeconds: v.targetSeconds } })
        );
      }
      const session = await tx.focusSession.findFirst({ where: { id: v.id, userId } });
      if (!session) throw Error('NOT_FOUND');
      if (session.endedAt) return { count: 0 };
      const now = new Date();
      const elapsed = session.pausedAt
        ? 0
        : Math.max(
            0,
            Math.floor(
              (now.getTime() - (session.segmentStartedAt || session.startedAt).getTime()) / 1000,
            ),
          );
      const total = Math.min(
        session.seconds + elapsed,
        session.targetSeconds ?? Number.MAX_SAFE_INTEGER,
      );
      if (v.action === 'pause')
        return tx.focusSession.updateMany({
          where: { id: session.id, userId, endedAt: null, pausedAt: null },
          data: { pausedAt: now, seconds: total, status: 'paused' },
        });
      if (v.action === 'resume')
        return tx.focusSession.updateMany({
          where: { id: session.id, userId, endedAt: null, pausedAt: { not: null } },
          data: { pausedAt: null, segmentStartedAt: now, status: 'running' },
        });
      return tx.focusSession.updateMany({
        where: {
          id: session.id,
          userId,
          endedAt: null,
          seconds: session.seconds,
          pausedAt: session.pausedAt,
        },
        data: {
          endedAt: now,
          status: v.action === 'cancel' ? 'cancelled' : 'completed',
          seconds: v.action === 'cancel' ? 0 : total,
        },
      });
    },
    { maxWait: 10000, timeout: 15000 },
  );
}
