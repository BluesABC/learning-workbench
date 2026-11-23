import 'server-only';
import { z } from 'zod';
import { db } from '@/lib/db/runtime';
import { DocumentError } from '@/features/documents/service';
import { parsePlanMarkdown } from './markdown';
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v)
  .nullable();
export const importConfirm = z.object({
  id: z.string(),
  title: z.string().trim().min(1).max(120),
  tasks: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        done: z.boolean(),
        dueOn: date,
        priority: z.enum(['normal', 'high', 'low']),
      }),
    )
    .min(1)
    .max(80),
});
export async function previewPlan(userId: string, file: File) {
  if (!/\.(md|markdown)$/i.test(file.name) || file.size > 1024 * 1024)
    throw new DocumentError(400, '请上传不超过 1 MB 的 .md 文档');
  const markdown = await file.text();
  if (!markdown.trim() || markdown.length > 200000 || markdown.includes('\u0000'))
    throw new DocumentError(400, '文档为空或内容过长，请使用 UTF-8 Markdown 文本');
  const preview = parsePlanMarkdown(markdown, file.name);
  const draft = await db.planImport.create({
    data: { userId, filename: file.name.slice(0, 160), markdown, payload: preview },
  });
  return { id: draft.id, filename: draft.filename, markdown, ...preview };
}
export async function confirmPlan(userId: string, body: unknown) {
  const p = importConfirm.parse(body);
  return db.$transaction(async (tx) => {
    const draft = await tx.planImport.findFirst({ where: { id: p.id, userId } });
    if (!draft) throw new DocumentError(404, '导入草稿不存在');
    if (draft.planId) return tx.plan.findFirstOrThrow({ where: { id: draft.planId, userId } });
    const claim = await tx.planImport.updateMany({
      where: { id: p.id, userId, status: 'pending' },
      data: { status: 'importing' },
    });
    if (!claim.count) {
      const latest = await tx.planImport.findFirst({ where: { id: p.id, userId } });
      if (latest?.planId) return tx.plan.findFirstOrThrow({ where: { id: latest.planId, userId } });
      throw new DocumentError(409, '导入已在处理中，请稍后刷新');
    }
    const plan = await tx.plan.create({
      data: {
        userId,
        title: p.title,
        description: `从 ${draft.filename} 导入`,
        markdown: draft.markdown,
        tasks: { create: p.tasks.map((t) => ({ ...t, completedAt: t.done ? new Date() : null })) },
      },
    });
    await tx.planImport.update({
      where: { id: p.id },
      data: { status: 'imported', planId: plan.id },
    });
    return plan;
  });
}
