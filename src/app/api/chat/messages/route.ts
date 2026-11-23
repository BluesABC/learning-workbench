import { getSession } from '@/lib/auth/session';
import { listChat } from '@/features/chat/service';
export async function GET(request: Request) {
  if (!(await getSession())) return Response.json({ error: '请先登录' }, { status: 401 });
  try {
    const cursor = new URL(request.url).searchParams.get('cursor') || undefined;
    return Response.json(await listChat(cursor), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch {
    return Response.json({ error: '消息游标无效' }, { status: 400 });
  }
}
