import { z } from 'zod';
import { db } from '@/lib/db/runtime';
import { documentRequest } from '@/features/documents/http';
import { DocumentError } from '@/features/documents/service';
import { searchKnowledge } from '@/features/knowledge/service';
export function GET(request: Request) {
  return documentRequest(request, false, async (userId) => {
    const query = new URL(request.url).searchParams.get('query');
    return query
      ? searchKnowledge(userId, query.slice(0, 1000))
      : db.knowledgeDocument.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          select: { id: true, title: true, status: true, error: true, content: true },
        });
  });
}
export function POST(request: Request) {
  return documentRequest(request, true, async (userId) => {
    const contentType = request.headers.get('content-type') || '';
    let title = '';
    let content = '';
    if (contentType.includes('multipart/form-data')) {
      if (Number(request.headers.get('content-length') || 0) > 6000000)
        throw new DocumentError(400, '文件最多 5 MB');
      const form = await request.formData();
      const file = form.get('file');
      if (!(file instanceof File) || file.size > 5000000)
        throw new DocumentError(400, '请选择不超过 5 MB 的文件');
      title = file.name;
      const ext = title.split('.').pop()?.toLowerCase();
      if (['txt', 'md'].includes(ext || '')) content = await file.text();
      else if (ext === 'pdf') {
        const { PDFParse } = await import('pdf-parse');
        const parser = new PDFParse({ data: Buffer.from(await file.arrayBuffer()) });
        try {
          content = (await parser.getText()).text;
        } finally {
          await parser.destroy();
        }
      } else if (ext === 'docx') {
        const mammoth = await import('mammoth');
        content = (await mammoth.extractRawText({ buffer: Buffer.from(await file.arrayBuffer()) }))
          .value;
      } else throw new DocumentError(400, '支持 TXT、Markdown、PDF、DOCX');
    } else {
      const p = z
        .object({
          title: z.string().trim().min(1).max(160),
          content: z.string().trim().min(10).max(200000),
        })
        .parse(await request.json());
      title = p.title;
      content = p.content;
    }
    if (content.trim().length < 10 || content.length > 200000)
      throw new DocumentError(400, '提取文本需为 10–200000 字符；扫描 PDF 需要先 OCR');
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
      const existing = await tx.knowledgeDocument.findMany({
        where: { userId, title: title.slice(0, 160) },
      });
      for (const old of existing) {
        await tx.job.deleteMany({ where: { userId, key: `index:${old.id}` } });
        await tx.knowledgeDocument.delete({ where: { id: old.id } });
      }
      const doc = await tx.knowledgeDocument.create({
        data: { userId, title: title.slice(0, 160), content },
      });
      await tx.job.create({
        data: { userId, key: `index:${doc.id}`, kind: 'index', payload: { documentId: doc.id } },
      });
      return doc;
    });
  });
}
export function DELETE(request: Request) {
  return documentRequest(request, true, async (userId) => {
    const { id } = z.object({ id: z.string() }).parse(await request.json());
    return db.$transaction(async (tx) => {
      await tx.job.deleteMany({ where: { userId, key: `index:${id}` } });
      return tx.knowledgeDocument.deleteMany({ where: { id, userId } });
    });
  });
}
