-- AlterTable
ALTER TABLE "User" ADD COLUMN "passwordResetTokenLookup" TEXT;
ALTER TABLE "User" ADD COLUMN "emailVerificationTokenLookup" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_passwordResetTokenLookup_key" ON "User"("passwordResetTokenLookup");
CREATE UNIQUE INDEX "User_emailVerificationTokenLookup_key" ON "User"("emailVerificationTokenLookup");
