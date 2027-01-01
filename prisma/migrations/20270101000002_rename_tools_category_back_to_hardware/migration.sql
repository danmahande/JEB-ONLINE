-- Rename the product category "TOOLS" back to "HARDWARE" (2027-01).
-- "Tools" described only part of the rack — cement, iron sheets, nails
-- and padlocks are hardware, not tools — and the storefront's category
-- axis is honest names only. Product.category is a plain string column,
-- so this is a single UPDATE, the mirror of the earlier rename.
--
-- The app is deploy-order safe either way: every read boundary
-- (/api/products, /api/admin/products, the PDP) folds interim "TOOLS"
-- rows onto "HARDWARE" via normalizeCategory (src/lib/catalog-category.ts),
-- and a HARDWARE category filter matches both spellings until this runs.
-- Stock codes are untouched — HWD-… productIds are stable identifiers.

UPDATE "Product" SET "category" = 'HARDWARE' WHERE "category" = 'TOOLS';
