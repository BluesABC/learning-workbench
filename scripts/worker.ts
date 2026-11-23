import 'dotenv/config';
import { scheduleReviews, runOneJob } from '../src/jobs/runner';
import { db } from '../src/lib/db/runtime';
let stopped = false;
process.on('SIGTERM', () => {
  stopped = true;
});
process.on('SIGINT', () => {
  stopped = true;
});
let lastSchedule = 0;
try {
  do {
    if (Date.now() - lastSchedule > 3600000) {
      await scheduleReviews();
      lastSchedule = Date.now();
    }
    const worked = await runOneJob();
    if (process.argv.includes('--once')) break;
    if (!worked) await new Promise((r) => setTimeout(r, 1500));
  } while (!stopped);
} finally {
  await db.$disconnect();
}
