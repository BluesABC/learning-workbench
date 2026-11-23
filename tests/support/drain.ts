import 'dotenv/config';
import { runOneJob } from '../../src/jobs/runner';
import { db } from '../../src/lib/db/runtime';
try {
  for (let i = 0; i < 40; i++) {
    if (!(await runOneJob())) {
      const waiting = process.env.TEST_JOB_EMAIL
        ? await db.job.count({
            where: { user: { email: process.env.TEST_JOB_EMAIL }, status: 'queued', attempts: 0 },
          })
        : 0;
      if (!waiting) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  if (process.env.TEST_JOB_EMAIL) {
    const pending = await db.job.findMany({
      where: { user: { email: process.env.TEST_JOB_EMAIL }, status: { in: ['queued', 'running'] } },
      select: { kind: true, status: true, error: true, attempts: true },
    });
    if (pending.length) throw new Error('后台任务未完成：' + JSON.stringify(pending));
  }
} finally {
  await db.$disconnect();
}
