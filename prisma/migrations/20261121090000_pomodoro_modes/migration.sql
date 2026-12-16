ALTER TABLE "FocusSession" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'focus', ADD COLUMN "targetSeconds" INTEGER;
ALTER TABLE "FocusSession" ADD CONSTRAINT "FocusSession_target_check" CHECK ("targetSeconds" IS NULL OR "targetSeconds" BETWEEN 60 AND 86400);
ALTER TABLE "FocusSession" ADD CONSTRAINT "FocusSession_mode_check" CHECK ("mode" IN ('focus', 'break'));
