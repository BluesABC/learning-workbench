CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE "KnowledgeChunk" ALTER COLUMN "embedding" TYPE vector(1024) USING NULL;
CREATE INDEX "KnowledgeChunk_embedding_idx" ON "KnowledgeChunk" USING hnsw (embedding vector_cosine_ops);
