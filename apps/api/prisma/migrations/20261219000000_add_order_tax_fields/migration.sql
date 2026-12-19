-- AlterTable
ALTER TABLE "Order" ADD COLUMN "taxAmount" DECIMAL(10,2);
ALTER TABLE "Order" ADD COLUMN "taxRate" DECIMAL(5,4);
ALTER TABLE "Order" ADD COLUMN "countryOfConsumption" TEXT;
