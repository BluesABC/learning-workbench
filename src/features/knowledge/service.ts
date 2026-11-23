import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db/runtime';
export async function embed(texts: string[]) {
  const model = process.env.EMBEDDING_MODEL;
  if (!model) return null;
  const base = process.env.EMBEDDING_BASE_URL;
  const key = process.env.EMBEDDING_API_KEY;
  if (!base || !key) throw Error('向量服务配置不完整');
  const response = await fetch(base.replace(/\/$/, '') + '/embeddings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input: texts, dimensions: 1024 }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error(`向量服务响应 ${response.status}`);
  const body = await response.json();
  const values = (body.data as { index: number; embedding: number[] }[])
    .sort((a, b) => a.index - b.index)
    .map((x) => x.embedding);
  if (
    values.length !== texts.length ||
    values.some((v) => v.length !== 1024 || v.some((n) => !Number.isFinite(n)))
  )
    throw Error('向量必须为 1024 维，数量必须匹配');
  return { model, values };
}
export function splitKnowledge(text: string) {
  const chunks: string[] = [];
  for (let start = 0; start < text.length; start += 700)
    chunks.push(text.slice(start, start + 900));
  return chunks;
}
export async function indexKnowledge(id: string, userId: string) {
  const document = await db.knowledgeDocument.findFirst({ where: { id, userId } });
  if (!document) return;
  const chunks = splitKnowledge(document.content);
  const embeddings = await embed(chunks);
  await db.$transaction(
    async (tx) => {
      const owned = await tx.knowledgeDocument.findFirst({ where: { id, userId } });
      if (!owned) return;
      await tx.knowledgeChunk.deleteMany({ where: { documentId: id } });
      for (let position = 0; position < chunks.length; position++) {
        const key = randomUUID();
        await tx.knowledgeChunk.create({
          data: {
            id: key,
            documentId: id,
            position,
            content: chunks[position],
            embeddingModel: embeddings?.model,
          },
        });
        if (embeddings)
          await tx.$executeRaw`UPDATE "KnowledgeChunk" SET embedding=${JSON.stringify(embeddings.values[position])}::vector WHERE id=${key}`;
      }
      await tx.knowledgeDocument.update({ where: { id }, data: { status: 'ready', error: null } });
    },
    { timeout: 30000 },
  );
}
export async function searchKnowledge(userId: string, query: string) {
  const embedding = await embed([query]).catch(() => null);
  if (embedding) {
    const rows = await db.$queryRaw<
      { documentId: string; title: string; position: number; content: string; score: number }[]
    >`SELECT c."documentId",d.title,c.position,c.content,1-(c.embedding <=> ${JSON.stringify(embedding.values[0])}::vector) AS score FROM "KnowledgeChunk" c JOIN "KnowledgeDocument" d ON c."documentId"=d.id WHERE d."userId"=${userId} AND d.status='ready' AND c."embeddingModel"=${embedding.model} AND c.embedding IS NOT NULL ORDER BY c.embedding <=> ${JSON.stringify(embedding.values[0])}::vector LIMIT 5`;
    if (rows.length) return rows.map((r) => ({ ...r, source: 'vector' }));
  }
  const tokens = Array.from(new Set(query.toLowerCase().match(/[a-z0-9]+|[\u4e00-\u9fff]/g) || []));
  if (!tokens.length) return [];
  const rows = await db.$queryRaw<
    { documentId: string; title: string; position: number; content: string; score: number }[]
  >`SELECT c."documentId",d.title,c.position,c.content,
      (SELECT COUNT(*)::float FROM jsonb_array_elements_text(${JSON.stringify(tokens)}::jsonb) token WHERE strpos(lower(c.content),token.value)>0)/${tokens.length} AS score
      FROM "KnowledgeChunk" c JOIN "KnowledgeDocument" d ON c."documentId"=d.id
      WHERE d."userId"=${userId} AND d.status='ready'
      AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(${JSON.stringify(tokens)}::jsonb) token WHERE strpos(lower(c.content),token.value)>0)
      ORDER BY score DESC,c.id LIMIT 5`;
  return rows.map((r) => ({ ...r, source: 'keyword' }));
}
