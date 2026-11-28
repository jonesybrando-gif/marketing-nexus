-- CreateTable
CREATE TABLE "AgencyBriefing" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "forDate" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyBriefing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgencyBriefing_agencyId_userId_createdAt_idx" ON "AgencyBriefing"("agencyId", "userId", "createdAt");

-- AddForeignKey
ALTER TABLE "AgencyBriefing" ADD CONSTRAINT "AgencyBriefing_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
