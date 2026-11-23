import { shouldRespondInGroup } from '@/features/assistant/routing';
import { z } from 'zod';
import { db } from '@/lib/db/runtime';
export const outgoingMessage = z.object({
  type: z.literal('message'),
  clientId: z
    .string()
    .min(8)
    .max(80)
    .refine((id) => !id.startsWith('assistant:'), '保留的消息标识'),
  content: z.string().trim().min(1).max(2000),
  replyToId: z.string().max(100).nullable().optional(),
});
const select = {
  user: { select: { id: true, name: true, image: true } },
  replyTo: { select: { id: true, content: true, user: { select: { id: true, name: true } } } },
};
type Row = Awaited<ReturnType<typeof listChat>>['messages'][number];
export type ChatDTO = Row;
export async function listChat(cursor?: string) {
  const anchor = cursor
    ? await db.chatMessage.findUnique({
        where: { id: cursor },
        select: { id: true, createdAt: true },
      })
    : null;
  if (cursor && !anchor) throw Error('INVALID_CURSOR');
  const rows = await db.chatMessage.findMany({
    where: anchor
      ? {
          OR: [
            { createdAt: { lt: anchor.createdAt } },
            { createdAt: anchor.createdAt, id: { lt: anchor.id } },
          ],
        }
      : {},
    include: select,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 51,
  });
  const more = rows.length > 50;
  const page = rows.slice(0, 50);
  return {
    messages: page.reverse().map((r) => ({
      id: r.id,
      clientId: r.clientId,
      content: r.content,
      createdAt: r.createdAt.toISOString(),
      user: r.clientId.startsWith('assistant:') ? { id: 'learning-assistant', name: '小知 · 学习助理', image: null } : r.user,
      replyTo: r.replyTo
        ? { id: r.replyTo.id, content: r.replyTo.content.slice(0, 160), user: r.replyTo.user }
        : null,
    })),
    nextCursor: more ? page[0]?.id : null,
  };
}
export async function storeChat(userId: string, value: unknown) {
  const p = outgoingMessage.parse(value);
  const row = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
    const existing = await tx.chatMessage.findUnique({
      where: { userId_clientId: { userId, clientId: p.clientId } },
      include: select,
    });
    if (existing) return { row: existing, duplicate: true };
    const recent = await tx.chatMessage.count({
      where: { userId, createdAt: { gt: new Date(Date.now() - 10000) } },
    });
    if (recent >= 8) throw Error('RATE_LIMIT');
    if (p.replyToId && !(await tx.chatMessage.findUnique({ where: { id: p.replyToId } })))
      throw Error('REPLY_NOT_FOUND');
    const created = await tx.chatMessage.create({
      data: { userId, clientId: p.clientId, content: p.content, replyToId: p.replyToId },
      include: select,
    });
    if (shouldRespondInGroup(created.content, '小知')) {
      await tx.job.createMany({
        data: [
          {
            userId,
            key: 'chat-agent:' + created.id,
            kind: 'chat-agent',
            payload: { messageId: created.id },
          },
        ],
        skipDuplicates: true,
      });
    }
    return { row: created, duplicate: false };
  });
  const r = row.row;
  return {
    duplicate: row.duplicate,
    message: {
      id: r.id,
      clientId: r.clientId,
      content: r.content,
      createdAt: r.createdAt.toISOString(),
      user: r.clientId.startsWith('assistant:') ? { id: 'learning-assistant', name: '小知 · 学习助理', image: null } : r.user,
      replyTo: r.replyTo
        ? { id: r.replyTo.id, content: r.replyTo.content.slice(0, 160), user: r.replyTo.user }
        : null,
    },
  };
}
