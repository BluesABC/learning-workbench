-- DropIndex
DROP INDEX IF EXISTS "KnowledgeChunk_embedding_idx";

-- AlterTable
ALTER TABLE "FocusSession" ADD COLUMN     "pausedAt" TIMESTAMP(3),
ADD COLUMN     "segmentStartedAt" TIMESTAMP(3),
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'running';

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'active';

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "dueOn" TEXT,
ADD COLUMN     "priority" TEXT NOT NULL DEFAULT 'normal';
