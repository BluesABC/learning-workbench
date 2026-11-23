import { getSession } from '@/lib/auth/session';
import { db } from '@/lib/db/runtime';
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return Response.json({ error: '请先登录' }, { status: 401 });
  const { id } = await params;
  const p = await db.plan.findFirst({ where: { id, userId: s.user.id } });
  if (!p) return Response.json({ error: '计划不存在' }, { status: 404 });
  return new Response(p.markdown || `# ${p.title}\n\n${p.description}`, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(p.title)}.md`,
      'Cache-Control': 'private, no-store',
    },
  });
}
