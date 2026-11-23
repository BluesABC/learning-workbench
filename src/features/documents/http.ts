import 'server-only';
import { getSession } from '@/lib/auth/session';
import { DocumentError } from './service';
import { ZodError } from 'zod';
export async function documentRequest(
  request: Request,
  write: boolean,
  run: (userId: string) => Promise<unknown>,
) {
  if (write && request.headers.get('origin') !== new URL(process.env.BETTER_AUTH_URL!).origin)
    return Response.json({ error: '请求来源无效' }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ error: '请先登录' }, { status: 401 });
  try {
    return Response.json(await run(session.user.id), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (e) {
    if (e instanceof DocumentError)
      return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError || e instanceof SyntaxError)
      return Response.json(
        { error: '标题需为 1–120 字，正文最多 20 万字符，版本号必须有效。' },
        { status: 400 },
      );
    console.error('文档操作失败', e);
    return Response.json({ error: '操作失败，请稍后重试' }, { status: 500 });
  }
}
