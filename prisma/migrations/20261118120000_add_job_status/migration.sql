-- NOTE: Adds the job lifecycle status.
CREATE TYPE "EJobStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REMOVED');

ALTER TABLE "Job"
  ADD COLUMN "status" "EJobStatus" NOT NULL DEFAULT 'ACTIVE';

CREATE INDEX "Job_status_postedAt_idx" ON "Job"("status", "postedAt");
