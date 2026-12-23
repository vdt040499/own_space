-- AlterTable
ALTER TABLE "Title" ADD COLUMN     "categoryId" TEXT;

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");

-- CreateIndex
CREATE INDEX "Title_categoryId_idx" ON "Title"("categoryId");

-- CreateIndex
CREATE INDEX "TitleGenre_genreId_idx" ON "TitleGenre"("genreId");

-- AddForeignKey
ALTER TABLE "Title" ADD CONSTRAINT "Title_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Only videos are filed under a category.
ALTER TABLE "Title" ADD CONSTRAINT "Title_comic_has_no_category"
  CHECK ("type" = 'VIDEO' OR "categoryId" IS NULL);
