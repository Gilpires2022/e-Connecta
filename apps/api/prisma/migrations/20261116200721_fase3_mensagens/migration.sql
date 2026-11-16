-- AlterTable
ALTER TABLE "EmailAccount" ADD COLUMN     "lastSyncAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "EmailMessage" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "providerId" TEXT NOT NULL,
    "threadId" TEXT,
    "folder" TEXT NOT NULL DEFAULT 'inbox',
    "fromName" TEXT,
    "fromAddress" TEXT,
    "toList" JSONB NOT NULL DEFAULT '[]',
    "ccList" JSONB NOT NULL DEFAULT '[]',
    "subject" TEXT NOT NULL DEFAULT '',
    "snippet" TEXT NOT NULL DEFAULT '',
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "isStarred" BOOLEAN NOT NULL DEFAULT false,
    "hasAttachments" BOOLEAN NOT NULL DEFAULT false,
    "messageIdHeader" TEXT,
    "references" TEXT,
    "bodyHtml" TEXT,
    "bodyText" TEXT,
    "bodyFetchedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RemoteImage" (
    "urlHash" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RemoteImage_pkey" PRIMARY KEY ("urlHash")
);

-- CreateIndex
CREATE INDEX "EmailMessage_folder_receivedAt_idx" ON "EmailMessage"("folder", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "EmailMessage_accountId_providerId_key" ON "EmailMessage"("accountId", "providerId");

-- AddForeignKey
ALTER TABLE "EmailMessage" ADD CONSTRAINT "EmailMessage_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "EmailAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
