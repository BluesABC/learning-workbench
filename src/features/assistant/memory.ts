import { db } from '@/lib/db/runtime';
import { explicitPreferences } from './preferences';

export async function updateExplicitPreferences(userId: string, message: string) {
  const updates = explicitPreferences(message);
  if (!updates.length) return;
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
    for (const update of updates) {
      const existing = await tx.userMemory.findMany({
        where: { userId, content: { startsWith: update.prefix } },
        orderBy: { createdAt: 'desc' },
      });
      if (existing.length) {
        await tx.userMemory.update({
          where: { id: existing[0].id },
          data: { content: update.content },
        });
        await tx.userMemory.deleteMany({
          where: { userId, id: { in: existing.slice(1).map((memory) => memory.id) } },
        });
      } else if ((await tx.userMemory.count({ where: { userId } })) < 20) {
        await tx.userMemory.create({ data: { userId, content: update.content } });
      }
    }
  });
}
