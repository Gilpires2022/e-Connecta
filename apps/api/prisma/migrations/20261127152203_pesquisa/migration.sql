-- AlterTable
ALTER TABLE "EmailMessage" ADD COLUMN     "searchBody" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "searchHead" TEXT NOT NULL DEFAULT '';

