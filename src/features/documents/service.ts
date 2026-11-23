import 'server-only';
import { prisma } from '@/lib/db';
import { z } from 'zod';
export const draftSchema = z.object({
  title: z.string().trim().min(1).max(120),
  content: z.string().max(200000),
});
export const saveSchema = draftSchema.extend({ version: z.number().int().positive() });
export class DocumentError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function findOwnedDocument(id: string, userId: string) {
  return prisma.document.findFirst({ where: { id, userId } });
}
export function listDocuments(userId: string) {
  return prisma.document.findMany({
    where: { userId },
    select: { id: true, title: true, version: true },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
  });
}
export function createDocument(userId: string, body: unknown) {
  const data = draftSchema.parse(body);
  return prisma.document.create({
    data: { ...data, userId, revisions: { create: { ...data, version: 1 } } },
  });
}
export async function saveDocument(id: string, userId: string, body: unknown) {
  const data = saveSchema.parse(body);
  return prisma.$transaction(async (tx) => {
    const old = await tx.document.findFirst({ where: { id, userId } });
    if (!old) throw new DocumentError(404, '文档不存在');
    // 条件更新是并发控制点；后续版本快照与更新在同一事务内。
    const changed = await tx.document.updateMany({
      where: { id, userId, version: data.version },
      data: { title: data.title, content: data.content, version: { increment: 1 } },
    });
    if (!changed.count) throw new DocumentError(409, '文档已在其他页面更新，当前草稿尚未保存。');
    await tx.documentRevision.createMany({
      data: [{ documentId: id, version: old.version, title: old.title, content: old.content }],
      skipDuplicates: true,
    });
    await tx.documentRevision.create({
      data: { documentId: id, version: data.version + 1, title: data.title, content: data.content },
    });
    return tx.document.findUniqueOrThrow({ where: { id } });
  });
}
export async function revisions(id: string, userId: string) {
  if (!(await findOwnedDocument(id, userId))) throw new DocumentError(404, '文档不存在');
  return prisma.documentRevision.findMany({
    where: { documentId: id },
    orderBy: { version: 'desc' },
    take: 50,
  });
}
