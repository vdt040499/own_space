-- Videos stop being a series: one VIDEO title has exactly one file.

-- Refuse rather than drop data: a title with several episodes must be split by hand.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Episode" GROUP BY "titleId" HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'A video title has more than one episode. Split it into separate titles first.';
  END IF;
END $$;

-- CreateTable
CREATE TABLE "Video" (
    "id" TEXT NOT NULL,
    "titleId" TEXT NOT NULL,
    "bunnyVideoId" TEXT,
    "durationSec" INTEGER,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Video_pkey" PRIMARY KEY ("id")
);

-- Keep the file of each title's single episode. Publishing now lives on the title.
INSERT INTO "Video" ("id", "titleId", "bunnyVideoId", "durationSec", "status", "error", "createdAt", "updatedAt")
SELECT "id", "titleId", "bunnyVideoId", "durationSec",
       CASE WHEN "status" = 'PUBLISHED' THEN 'READY'::"ContentStatus" ELSE "status" END,
       "error", "createdAt", "updatedAt"
FROM "Episode";

-- Every other video title gets an empty one.
INSERT INTO "Video" ("id", "titleId", "updatedAt")
SELECT gen_random_uuid()::text, "id", CURRENT_TIMESTAMP
FROM "Title" t
WHERE t."type" = 'VIDEO' AND NOT EXISTS (SELECT 1 FROM "Video" v WHERE v."titleId" = t."id");

-- A published video now needs a category; without one it goes back to draft.
UPDATE "Title" SET "status" = 'DRAFT'
WHERE "type" = 'VIDEO' AND "status" = 'PUBLISHED' AND "categoryId" IS NULL;

DROP TABLE "Episode";

-- CreateIndex
CREATE UNIQUE INDEX "Video_titleId_key" ON "Video"("titleId");

-- CreateIndex
CREATE UNIQUE INDEX "Video_bunnyVideoId_key" ON "Video"("bunnyVideoId");

-- AddForeignKey
ALTER TABLE "Video" ADD CONSTRAINT "Video_titleId_fkey" FOREIGN KEY ("titleId") REFERENCES "Title"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Video" ADD CONSTRAINT "Video_never_published"
  CHECK ("status" <> 'PUBLISHED');

ALTER TABLE "Title" ADD CONSTRAINT "Title_published_video_has_category"
  CHECK (NOT ("type" = 'VIDEO' AND "status" = 'PUBLISHED' AND "categoryId" IS NULL));
