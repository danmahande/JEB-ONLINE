ALTER TABLE "Product" ADD COLUMN "currentStockKg" DOUBLE PRECISION;
ALTER TABLE "StockMovement" ALTER COLUMN "delta" TYPE DOUBLE PRECISION USING "delta"::DOUBLE PRECISION;
ALTER TABLE "StockMovement" ALTER COLUMN "resultingStock" TYPE DOUBLE PRECISION USING "resultingStock"::DOUBLE PRECISION;
ALTER TABLE "StockMovement" ADD COLUMN "unit" TEXT;

UPDATE "Product"
SET "currentStockKg" = "currentStock" * COALESCE(
  NULLIF(regexp_replace(COALESCE("weight", ''), '[^0-9.]', '', 'g'), '')::DOUBLE PRECISION,
  1
)
WHERE "category" = 'GRAINS';

UPDATE "Product"
SET "merchantName" = 'Jeb Online'
WHERE "merchantName" = 'Meridian Supply Co.';
