import { today } from '@/features/learning/service';
import { z } from 'zod';
import { db } from '@/lib/db/runtime';
import { structuredAgent } from './structured-agent';
import { modelConfig } from '@/lib/ai/config';
import { shouldRespondInGroup } from './routing';

export async function respondToGroup(userId: string, jobId: string, payload: unknown) {
  const { messageId } = z.object({ messageId: z.string() }).parse(payload);
  const source = await db.chatMessage.findFirst({ where: { id: messageId, userId } });
  if (!source || !shouldRespondInGroup(source.content, '小知')) return;
  async function notice(content: string) {
    await db.chatMessage.upsert({
      where: { userId_clientId: { userId, clientId: 'assistant:' + messageId } },
      create: {
        userId,
        clientId: 'assistant:' + messageId,
        replyToId: messageId,
        content: '小知：' + content,
      },
      update: {},
    });
  }
  if (!modelConfig().configured) {
    await notice('模型服务尚未配置，暂时无法回复。');
    return;
  }
  const existing = await db.agentRun.findUnique({ where: { id: jobId } });
  if (existing) {
    if (existing.status !== 'completed')
      await notice('上次处理未能确认完成，请先检查计时或计划状态，再重新提问。');
    return;
  }
  const claimed = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
    const running = await tx.agentRun.count({
      where: { userId, status: 'running', startedAt: { gt: new Date(Date.now() - 180000) } },
    });
    const usage = await tx.agentRun.aggregate({
      where: { userId, startedAt: { gte: new Date(today() + 'T00:00:00+08:00') } },
      _sum: { tokens: true },
    });
    if (running || (usage._sum.tokens ?? 0) >= Number(process.env.AI_DAILY_TOKEN_LIMIT || 100000))
      return null;
    const conversation =
      (await tx.conversation.findFirst({
        where: { userId, title: '群聊求助' },
        orderBy: { updatedAt: 'desc' },
      })) ?? (await tx.conversation.create({ data: { userId, title: '群聊求助' } }));
    await tx.agentRun.create({ data: { id: jobId, userId, model: modelConfig().model } });
    return conversation;
  });
  if (!claimed) {
    await notice('当前有回复正在生成或今日额度已用完，请稍后再试。');
    return;
  }
  const conversation = claimed;
  try {
    const result = await structuredAgent(
      userId,
      conversation.id,
      source.content,
      jobId,
      AbortSignal.timeout(90000),
      'group',
    );
    await db.$transaction([
      db.message.create({
        data: { conversationId: conversation.id, role: 'user', content: source.content },
      }),
      db.message.create({
        data: {
          conversationId: conversation.id,
          role: 'assistant',
          content: JSON.stringify(result.decision),
        },
      }),
      db.chatMessage.create({
        data: {
          userId,
          clientId: 'assistant:' + messageId,
          replyToId: source.id,
          content:
            '小知：' +
            (result.decision.tool_to_call
              ? '已处理你的请求，具体结果请到学习助手中的“群聊求助”会话查看。'
              : result.decision.reply_message.slice(0, 1800)),
        },
      }),
      db.agentRun.update({
        where: { id: jobId },
        data: { status: 'completed', tokens: result.tokens, completedAt: new Date() },
      }),
    ]);
  } catch {
    await db.agentRun.update({
      where: { id: jobId },
      data: { status: 'failed', error: '群聊处理失败，请检查状态后重试', completedAt: new Date() },
    });
    await notice('本次处理未能完成，请先检查计时或计划状态后重试。');
  }
}
