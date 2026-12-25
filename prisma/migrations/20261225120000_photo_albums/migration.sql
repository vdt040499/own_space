-- Photo albums: a third type of title with many photos. Only adds things.

-- AlterEnum
ALTER TYPE "TitleType" ADD VALUE 'ALBUM';

-- CreateTable
CREATE TABLE "Photo" (
    "id" TEXT NOT NULL,
    "titleId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'PROCESSING',
    "error" TEXT,
    "sourceKey" TEXT,
    "imageKey" TEXT,
    "thumbKey" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Photo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Photo_sourceKey_key" ON "Photo"("sourceKey");

-- CreateIndex
CREATE INDEX "Photo_titleId_position_idx" ON "Photo"("titleId", "position");

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_titleId_fkey" FOREIGN KEY ("titleId") REFERENCES "Title"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A photo is only ever being processed, ready or failed.
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_status_is_a_file_status"
  CHECK ("status" IN ('PROCESSING', 'READY', 'FAILED'));

-- Readers get READY photos, so those must be complete.
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_ready_has_files"
  CHECK (
    "status" <> 'READY'
    OR (
      "imageKey" IS NOT NULL
      AND "thumbKey" IS NOT NULL
      AND "width" IS NOT NULL
      AND "height" IS NOT NULL
      AND "width" > 0
      AND "height" > 0
    )
  );
