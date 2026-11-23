import { z } from 'zod';
import { db } from '@/lib/db/runtime';
import { getSession } from '@/lib/auth/session';
import { modelConfig } from '@/lib/ai/config';
import { today } from '@/features/learning/service';
import { structuredAgent } from '@/features/assistant/structured-agent';

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(process.env.BETTER_AUTH_URL!).origin)
    return Response.json({ error: '请求来源无效' }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ error: '请先登录' }, { status: 401 });
  if (!modelConfig().configured)
    return Response.json({ error: '模型服务尚未配置' }, { status: 503 });
  const parsed = z
    .object({ message: z.string().trim().min(1).max(12000), conversationId: z.string().optional() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: '消息格式无效' }, { status: 400 });
  const userId = session.user.id;
  const { message, conversationId } = parsed.data;
  let conversation = conversationId
    ? await db.conversation.findFirst({ where: { id: conversationId, userId } })
    : null;
  if (conversationId && !conversation)
    return Response.json({ error: '会话不存在' }, { status: 404 });
  const run = await db.$transaction(async (tx) => {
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
    return tx.agentRun.create({ data: { userId, model: modelConfig().model } });
  });
  if (!run) return Response.json({ error: '已有回复正在生成或今日额度已用完' }, { status: 429 });
  const runId = run.id;
  async function generate(onDelta?: (text: string) => void) {
    try {
      conversation ??= await db.conversation.create({
        data: { userId, title: message.slice(0, 40) },
      });
      const result = await structuredAgent(
        userId,
        conversation.id,
        message,
        runId,
        AbortSignal.any([request.signal, AbortSignal.timeout(90000)]),
        'private',
        onDelta,
      );
      await db.$transaction([
        db.message.create({
          data: { conversationId: conversation.id, role: 'user', content: message },
        }),
        db.message.create({
          data: {
            conversationId: conversation.id,
            role: 'assistant',
            content: JSON.stringify(result.decision),
          },
        }),
        db.conversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } }),
        db.agentRun.update({
          where: { id: runId },
          data: { status: 'completed', tokens: result.tokens, completedAt: new Date() },
        }),
      ]);
      return { decision: result.decision, conversationId: conversation.id };
    } catch {
      await db.agentRun.update({
        where: { id: runId },
        data: {
          status: 'failed',
          error: '结构化路由或工具处理失败，请检查状态后重试',
          completedAt: new Date(),
        },
      });
      throw new Error('回复中断，请检查计时或计划状态后重试');
    }
  }
  if (request.headers.get('accept')?.includes('text/event-stream')) {
    const encoder = new TextEncoder();
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const emit = (event: unknown) => {
          if (!cancelled)
            controller.enqueue(encoder.encode('data: ' + JSON.stringify(event) + '\n\n'));
        };
        emit({ type: 'status', message: '正在思考…' });
        const heartbeat = setInterval(() => emit({ type: 'ping' }), 10000);
        try {
          const result = await generate((text) => emit({ type: 'delta', text }));
          emit({ type: 'done', ...result });
        } catch {
          emit({ type: 'error', message: '回复中断，请检查计时或计划状态后重试' });
        } finally {
          clearInterval(heartbeat);
          if (!cancelled) controller.close();
        }
      },
      cancel() {
        cancelled = true;
      },
    });
    return new Response(body, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  }
  try {
    const result = await generate();
    return Response.json(result.decision, {
      headers: { 'X-Conversation-Id': result.conversationId, 'Cache-Control': 'no-store' },
    });
  } catch {
    return Response.json({ error: '处理失败，请先检查计时或计划状态后重试' }, { status: 502 });
  }
}
