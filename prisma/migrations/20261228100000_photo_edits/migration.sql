-- An edited album photo keeps its unedited file and the settings of the edit. Only adds columns.

-- AlterTable
ALTER TABLE "Photo" ADD COLUMN     "edit" JSONB,
ADD COLUMN     "uneditedKey" TEXT;
