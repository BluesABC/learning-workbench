import { getSession } from '@/lib/auth/session';
import { mutate, snapshot } from '@/features/learning/service';
import { ZodError } from 'zod';
export async function GET() {
  const s = await getSession();
  if (!s) return Response.json({ error: '请先登录' }, { status: 401 });
  return Response.json(await snapshot(s.user.id), { headers: { 'Cache-Control': 'no-store' } });
}
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(process.env.BETTER_AUTH_URL!).origin)
    return Response.json({ error: '请求来源无效' }, { status: 403 });
  const s = await getSession();
  if (!s) return Response.json({ error: '请先登录' }, { status: 401 });
  try {
    await mutate(s.user.id, await request.json());
    return Response.json(await snapshot(s.user.id));
  } catch (e) {
    if (e instanceof ZodError || e instanceof SyntaxError)
      return Response.json({ error: '输入格式不正确' }, { status: 400 });
    if (e instanceof Error && e.message === 'NOT_FOUND')
      return Response.json({ error: '记录不存在' }, { status: 404 });
    console.error('学习操作失败', e);
    return Response.json({ error: '保存失败，请重试' }, { status: 500 });
  }
}
