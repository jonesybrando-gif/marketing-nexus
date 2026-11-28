-- Action Center: an owner and an optional due date on alerts and on AI opportunity statuses.
-- Both nullable; existing rows keep working (null owner = the client's primary manager).

-- AlterTable
ALTER TABLE "Alert" ADD COLUMN "ownerId" TEXT,
ADD COLUMN "dueAt" DATE;

-- AlterTable
ALTER TABLE "InsightStatus" ADD COLUMN "ownerId" TEXT,
ADD COLUMN "dueAt" DATE;

-- CreateIndex
CREATE INDEX "Alert_ownerId_idx" ON "Alert"("ownerId");

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsightStatus" ADD CONSTRAINT "InsightStatus_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
