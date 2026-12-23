-- AlterTable
ALTER TABLE "Solicitation" ADD COLUMN     "openedAt" TIMESTAMPTZ(6),
ADD COLUMN     "openedById" TEXT,
ADD COLUMN     "tabulationPublishedAt" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "BidFile" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "wrappedKey" BYTEA NOT NULL,
    "iv" BYTEA NOT NULL,
    "authTag" BYTEA NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BidFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BidFile_objectKey_key" ON "BidFile"("objectKey");

-- CreateIndex
CREATE INDEX "BidFile_submissionId_idx" ON "BidFile"("submissionId");

-- AddForeignKey
ALTER TABLE "Solicitation" ADD CONSTRAINT "Solicitation_openedById_fkey" FOREIGN KEY ("openedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BidFile" ADD CONSTRAINT "BidFile_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BidFile" ADD CONSTRAINT "BidFile_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
