-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN     "sourceKeys" TEXT[] DEFAULT ARRAY[]::TEXT[];
