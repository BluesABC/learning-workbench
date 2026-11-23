export type FocusClock = {
  seconds: number;
  startedAt: Date | string;
  segmentStartedAt: Date | string | null;
  pausedAt: Date | string | null;
  targetSeconds?: number | null;
};
export function focusClock(session: FocusClock, now: number) {
  const segment = session.pausedAt
    ? 0
    : Math.max(
        0,
        Math.floor(
          (now - new Date(session.segmentStartedAt ?? session.startedAt).getTime()) / 1000,
        ),
      );
  const elapsed = session.seconds + segment;
  const target = session.targetSeconds;
  return {
    elapsed: target == null ? elapsed : Math.min(target, elapsed),
    remaining: target == null ? null : Math.max(0, target - elapsed),
    expired: target != null && elapsed >= target,
  };
}
