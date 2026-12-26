-- Files that have to be deleted from storage or from the video provider. Only adds a table.

-- CreateEnum
CREATE TYPE "DeletionStore" AS ENUM ('PRIVATE', 'PUBLIC', 'VIDEO');

-- CreateTable
CREATE TABLE "PendingDeletion" (
    "id" TEXT NOT NULL,
    "store" "DeletionStore" NOT NULL,
    "key" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextTryAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingDeletion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PendingDeletion_nextTryAt_idx" ON "PendingDeletion"("nextTryAt");

-- CreateIndex
CREATE UNIQUE INDEX "PendingDeletion_store_key_key" ON "PendingDeletion"("store", "key");
