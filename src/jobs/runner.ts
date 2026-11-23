import { respondToGroup } from '@/features/assistant/group';
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db/runtime';
import { indexKnowledge } from '@/features/knowledge/service';
function day() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
}
export async function enqueueReview(userId: string, weekly = false) {
  let period = day();
  if (weekly) {
    const d = new Date(period + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    period = d.toISOString().slice(0, 10);
  }
  const key = `${weekly ? 'week' : 'review'}:${userId}:${period}`;
  await db.job.createMany({
    data: [{ userId, key, kind: weekly ? 'review-week' : 'review', payload: { period } }],
    skipDuplicates: true,
  });
  return db.job.findUniqueOrThrow({ where: { key } });
}
export async function scheduleReviews() {
  const users = await db.user.findMany({ select: { id: true } });
  for (const user of users) {
    await enqueueReview(user.id);
    if (new Date(day() + 'T12:00:00Z').getUTCDay() === 0) await enqueueReview(user.id, true);
  }
}
export async function runOneJob() {
  await db.job.updateMany({
    where: { status: 'running', attempts: { gte: 4 }, leaseUntil: { lt: new Date() } },
    data: {
      status: 'failed',
      error: '任务租约过期且超过重试上限',
      leaseToken: null,
      leaseUntil: null,
    },
  });
  const token = randomUUID();
  const jobs = await db.$queryRaw<
    { id: string }[]
  >`UPDATE "Job" SET status='running',attempts=attempts+1,"leaseToken"=${token},"leaseUntil"=NOW()+INTERVAL '5 minutes' WHERE id=(SELECT id FROM "Job" WHERE ((status='queued' AND "availableAt"<=NOW()) OR (status='running' AND "leaseUntil"<NOW())) AND attempts<4 ORDER BY CASE WHEN kind='chat-agent' THEN 0 ELSE 1 END,"createdAt" FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id`;
  if (!jobs.length) return false;
  const job = await db.job.findUniqueOrThrow({ where: { id: jobs[0].id } });
  try {
    if (job.kind === 'chat-agent') {
      await respondToGroup(job.userId, job.id, job.payload);
    } else if (job.kind === 'index') {
      const p = job.payload as { documentId: string };
      await indexKnowledge(p.documentId, job.userId);
    } else if (job.kind === 'review' || job.kind === 'review-week') {
      const [plans, focus, checkins] = await Promise.all([
        db.plan.findMany({ where: { userId: job.userId }, include: { tasks: true } }),
        db.focusSession.findMany({
          where: { userId: job.userId, mode: 'focus', endedAt: { not: null } },
        }),
        db.dailyCheckin.count({ where: { userId: job.userId } }),
      ]);
      const start = new Date((job.payload as { period: string }).period + 'T00:00:00+08:00');
      const tasks = plans.flatMap((p) => p.tasks);
      const finished = tasks.filter((t) => t.done && t.completedAt && t.completedAt >= start);
      const minutes = Math.floor(
        focus.filter((f) => f.endedAt && f.endedAt >= start).reduce((s, f) => s + f.seconds, 0) /
          60,
      );
      const content = `## 学习复盘\n\n${job.kind === 'review-week' ? '本周' : '今日'}完成 ${finished.length} 项任务，专注 ${minutes} 分钟。当前共有 ${tasks.length} 项任务，累计签到 ${checkins} 天。\n\n${tasks.some((t) => !t.done) ? '下一步：选择一项未完成任务，安排一段专注时间。' : '下一步：回顾学习笔记，制定下一个小目标。'}\n\n报告只提供建议，不自动修改计划。`;
      await db.notification.createMany({
        data: [
          {
            userId: job.userId,
            key: job.key,
            title: job.kind === 'review-week' ? '本周学习周报' : '学习复盘',
            content,
          },
        ],
        skipDuplicates: true,
      });
    } else throw Error('不支持的任务类型');
    await db.job.updateMany({
      where: { id: job.id, leaseToken: token },
      data: { status: 'completed', leaseToken: null, leaseUntil: null, error: null },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : '任务失败';
    await db.job.updateMany({
      where: { id: job.id, leaseToken: token },
      data: {
        status: job.attempts >= 4 ? 'failed' : 'queued',
        availableAt: new Date(Date.now() + Math.min(60000, job.attempts * 10000)),
        leaseToken: null,
        leaseUntil: null,
        error: message,
      },
    });
    if (job.kind === 'index') {
      const p = job.payload as { documentId: string };
      await db.knowledgeDocument.updateMany({
        where: { id: p.documentId, userId: job.userId },
        data: { status: job.attempts >= 4 ? 'failed' : 'queued', error: message },
      });
    }
  }
  return true;
}
