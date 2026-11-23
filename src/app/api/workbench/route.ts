import { modelConfig } from '@/lib/ai/config';
import { z } from 'zod';
import { db } from '@/lib/db/runtime';
import { documentRequest } from '@/features/documents/http';
import { DocumentError } from '@/features/documents/service';
import { acceptProposal } from '@/features/assistant/proposals';
import { memoryInput } from '@/features/assistant/schemas';
import { enqueueReview } from '@/jobs/runner';
export function GET(request: Request) {
  return documentRequest(request, false, async (userId) => {
    const url = new URL(request.url);
    const id = url.searchParams.get('conversation');
    if (id && !(await db.conversation.findFirst({ where: { id, userId } })))
      throw new DocumentError(404, '会话不存在');
    const messages = id
      ? await db.message.findMany({
          where: { conversationId: id, conversation: { userId } },
          orderBy: { createdAt: 'asc' },
          take: 100,
        })
      : [];
    return {
      configured: modelConfig().configured,
      conversations: await db.conversation.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        take: 30,
      }),
      messages,
      proposals: await db.proposal.findMany({
        where: { userId, status: 'pending' },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      memories: await db.userMemory.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
      notifications: await db.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      jobs: await db.job.findMany({
        where: { userId },
        select: { id: true, kind: true, status: true, error: true },
        take: 30,
      }),
      runs: await db.agentRun.findMany({
        where: { userId },
        include: { tools: true },
        orderBy: { startedAt: 'desc' },
        take: 10,
      }),
    };
  });
}
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('accept'), id: z.string() }),
  z.object({ action: z.literal('reject'), id: z.string() }),
  z.object({
    action: z.literal('memory'),
    id: z.string().optional(),
    content: memoryInput.shape.content,
  }),
  z.object({ action: z.literal('deleteMemory'), id: z.string() }),
  z.object({ action: z.literal('read'), id: z.string() }),
  z.object({ action: z.literal('review'), weekly: z.boolean().optional() }),
]);
export function POST(request: Request) {
  return documentRequest(request, true, async (userId) => {
    const p = schema.parse(await request.json());
    if (p.action === 'accept') return acceptProposal(p.id, userId);
    if (p.action === 'reject')
      return db.proposal.updateMany({
        where: { id: p.id, userId, status: 'pending' },
        data: { status: 'rejected' },
      });
    if (p.action === 'memory') {
      if (p.id) {
        const r = await db.userMemory.updateMany({
          where: { id: p.id, userId },
          data: { content: p.content },
        });
        if (!r.count) throw new DocumentError(404, '偏好不存在');
        return r;
      }
      if ((await db.userMemory.count({ where: { userId } })) >= 20)
        throw new DocumentError(400, '最多保存 20 条偏好');
      return db.userMemory.create({ data: { userId, content: p.content } });
    }
    if (p.action === 'deleteMemory')
      return db.userMemory.deleteMany({ where: { id: p.id, userId } });
    if (p.action === 'read')
      return db.notification.updateMany({ where: { id: p.id, userId }, data: { read: true } });
    return enqueueReview(userId, p.weekly);
  });
}
