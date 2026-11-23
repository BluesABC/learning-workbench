import { z } from 'zod';
import { db } from '@/lib/db/runtime';
import { mutate } from '@/features/learning/service';

export const pomodoroInput = z.object({
  action: z.enum(['start', 'pause', 'stop', 'query']),
  mode: z.enum(['focus', 'break']).optional(),
  duration: z.number().int().min(1).max(1440).optional(),
  countUp: z.boolean().default(false),
});
export async function pomodoroControl(userId: string, input: unknown) {
  const command = pomodoroInput.parse(input);
  if (command.action === 'start') {
    const existing = await db.focusSession.findFirst({ where: { userId, endedAt: null } });
    if (existing) {
      if (command.mode && existing.mode !== command.mode)
        return { error: '当前已有另一种计时，请先结束当前计时。' };
      if (existing.pausedAt) await mutate(userId, { action: 'resume', id: existing.id });
    } else {
      if (!command.mode) return { error: '请先确认开始专注还是休息。' };
      if (!command.countUp && !command.duration) return { error: '请先确认计时时长。' };
      await mutate(userId, {
        action: 'start',
        mode: command.mode,
        targetSeconds: command.countUp ? null : command.duration! * 60,
      });
    }
  }
  let active = await db.focusSession.findFirst({ where: { userId, endedAt: null } });
  if (!active) return { reply: '当前没有进行中的计时。', active: null };
  const elapsed =
    active.seconds +
    (active.pausedAt
      ? 0
      : Math.max(
          0,
          Math.floor((Date.now() - (active.segmentStartedAt ?? active.startedAt).getTime()) / 1000),
        ));
  const expired = active.targetSeconds !== null && elapsed >= active.targetSeconds;
  if (command.action === 'stop' || expired) {
    await mutate(userId, { action: 'finish', id: active.id });
    return { reply: expired ? '本次计时已到时并记录。' : '本次计时已结束并记录。', active: null };
  }
  if (command.action === 'pause') {
    await mutate(userId, { action: 'pause', id: active.id });
    active = await db.focusSession.findFirst({ where: { id: active.id, userId } });
  }
  return {
    reply:
      command.action === 'pause'
        ? '当前计时已暂停。'
        : command.action === 'start'
          ? '当前计时已就绪。'
          : '已读取当前计时状态。',
    active: active && {
      id: active.id,
      mode: active.mode,
      paused: !!active.pausedAt,
      elapsedSeconds: elapsed,
      remainingSeconds:
        active.targetSeconds === null ? null : Math.max(0, active.targetSeconds - elapsed),
    },
  };
}
