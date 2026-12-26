-- AlterTable
ALTER TABLE "RefreshToken" ADD COLUMN "sessionStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill: a family started when its oldest row was created (rotated rows are kept with usedAt).
UPDATE "RefreshToken" AS token
SET "sessionStartedAt" = family."startedAt"
FROM (
  SELECT "familyId", MIN("createdAt") AS "startedAt"
  FROM "RefreshToken"
  GROUP BY "familyId"
) AS family
WHERE token."familyId" = family."familyId";
