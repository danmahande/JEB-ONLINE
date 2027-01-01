-- Rename the product category "HARDWARE" to "TOOLS" (one farm-supplies
-- theme: "Tools" reads agricultural, "Hardware" read computer-store).
-- Product.category is a plain string column, so this is a single UPDATE.
--
-- The app is deploy-order safe either way: every read boundary
-- (/api/products, /api/admin/products, the PDP) folds legacy "HARDWARE"
-- rows onto "TOOLS" via normalizeCategory (src/lib/catalog-category.ts),
-- and a TOOLS category filter matches both spellings until this runs.
-- Stock codes are untouched — HWD-… productIds are stable identifiers.

UPDATE "Product" SET "category" = 'TOOLS' WHERE "category" = 'HARDWARE';
