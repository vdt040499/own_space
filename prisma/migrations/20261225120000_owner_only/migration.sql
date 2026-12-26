-- Titles only the ADMIN account may see. Every existing title keeps its place.
ALTER TABLE "Title" ADD COLUMN "ownerOnly" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Title" ADD CONSTRAINT "Title_owner_only_not_published"
  CHECK (NOT ("ownerOnly" AND "status" = 'PUBLISHED'));
