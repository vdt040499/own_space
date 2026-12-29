-- Colours read from each cover, for the light behind a page. Only adds columns.

-- AlterTable
ALTER TABLE "Title" ADD COLUMN     "coverColors" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "coverColorsKey" TEXT;

-- Three colours and the picture they are from, or neither.
ALTER TABLE "Title" ADD CONSTRAINT "Title_cover_colors_complete"
  CHECK (
    COALESCE(cardinality("coverColors"), 0)
      = CASE WHEN "coverColorsKey" IS NULL THEN 0 ELSE 3 END
  );
