-- Downloads are a permission per account, off until the owner turns it on. Only adds a column.

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "canDownload" BOOLEAN NOT NULL DEFAULT false;
