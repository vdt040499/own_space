-- Personal accounts: one login per friend, and progress kept per user. Only adds things.

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "blockedAt" TIMESTAMP(3),
ADD COLUMN     "shared" BOOLEAN NOT NULL DEFAULT false;

-- Until now every READER login was given to several friends at once.
UPDATE "User" SET "shared" = true WHERE "role" = 'READER';

-- CreateTable
CREATE TABLE "Progress" (
    "userId" TEXT NOT NULL,
    "titleId" TEXT NOT NULL,
    "chapterNumber" DECIMAL(7,2) NOT NULL,
    "page" INTEGER NOT NULL,
    "pageCount" INTEGER,
    "viewedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Progress_pkey" PRIMARY KEY ("userId","titleId")
);

-- CreateIndex
CREATE INDEX "Progress_userId_viewedAt_idx" ON "Progress"("userId", "viewedAt");

-- CreateIndex
CREATE INDEX "Progress_titleId_idx" ON "Progress"("titleId");

-- AddForeignKey
ALTER TABLE "Progress" ADD CONSTRAINT "Progress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Progress" ADD CONSTRAINT "Progress_titleId_fkey" FOREIGN KEY ("titleId") REFERENCES "Title"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A chapter and a page number are always positive.
ALTER TABLE "Progress" ADD CONSTRAINT "Progress_is_a_place"
  CHECK (
    "chapterNumber" > 0
    AND "page" > 0
    AND ("pageCount" IS NULL OR "pageCount" > 0)
  );
