ALTER TABLE "Plan" ADD COLUMN "markdown" TEXT NOT NULL DEFAULT '';
CREATE TABLE "PlanImport" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 "filename" TEXT NOT NULL,
 "markdown" TEXT NOT NULL,
 "payload" JSONB NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'pending',
 "planId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "PlanImport_userId_createdAt_idx" ON "PlanImport"("userId","createdAt");
CREATE TABLE "ChatMessage" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 "clientId" TEXT NOT NULL,
 "content" TEXT NOT NULL,
 "replyToId" TEXT REFERENCES "ChatMessage"(id) ON DELETE SET NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ChatMessage_userId_clientId_key" ON "ChatMessage"("userId","clientId");
CREATE INDEX "ChatMessage_createdAt_id_idx" ON "ChatMessage"("createdAt",id);
