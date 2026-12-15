-- CreateTable
CREATE TABLE "ShareVisit" (
    "id" TEXT NOT NULL,
    "shareLinkId" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "startsVisit" BOOLEAN NOT NULL,
    "visitorCode" TEXT NOT NULL,
    "country" TEXT,
    "device" TEXT NOT NULL,
    "byTraveller" BOOLEAN NOT NULL DEFAULT false,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShareVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShareVisitBackfill" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "country" TEXT,
    "device" TEXT NOT NULL,
    "opens" INTEGER NOT NULL,

    CONSTRAINT "ShareVisitBackfill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShareVisitBackfillDay" (
    "day" TEXT NOT NULL,
    "visitors" INTEGER NOT NULL,

    CONSTRAINT "ShareVisitBackfillDay_pkey" PRIMARY KEY ("day")
);

-- CreateIndex
CREATE INDEX "ShareVisit_shareLinkId_occurredAt_idx" ON "ShareVisit"("shareLinkId", "occurredAt");

-- CreateIndex
CREATE INDEX "ShareVisit_tripId_occurredAt_idx" ON "ShareVisit"("tripId", "occurredAt");

-- CreateIndex
CREATE INDEX "ShareVisit_occurredAt_idx" ON "ShareVisit"("occurredAt");

-- CreateIndex
CREATE INDEX "ShareVisitBackfill_day_idx" ON "ShareVisitBackfill"("day");
