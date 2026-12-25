-- The id an outside app gave its draft. Sending a draft twice finds the first.
ALTER TABLE "Title" ADD COLUMN "importId" TEXT;
CREATE UNIQUE INDEX "Title_importId_key" ON "Title"("importId");

CREATE TABLE "Device" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "Device_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Device_tokenHash_key" ON "Device"("tokenHash");
