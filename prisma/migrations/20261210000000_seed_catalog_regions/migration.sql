-- One-time catalog and region seed for production PostgreSQL.
-- Upserts preserve existing live product stock while restoring catalog fields.

INSERT INTO "RegionConfig" ("id", "region", "countryName", "currency", "symbol", "rateToUsd", "dutyRate", "vatRate", "shippingBase", "shippingPerKg", "etaDays", "etaDaysMin", "etaDaysMax", "isEac")
VALUES
  ('seed-UG', 'UG', 'UGANDA', 'UGX', 'USh', 3700, 0, 0.18, 5, 0.05, '1-2 DAYS', 1, 2, true),
  ('seed-SD', 'SD', 'SUDAN', 'SDG', 'SDG', 600, 0, 0.17, 24, 0.11, '5-8 DAYS', 5, 8, false),
  ('seed-TZ', 'TZ', 'TANZANIA', 'TZS', 'TSh', 2620, 0, 0.18, 15, 0.09, '3-5 DAYS', 3, 5, true),
  ('seed-CD', 'CD', 'DRC', 'CDF', 'FC', 2850, 0.05, 0.16, 28, 0.12, '4-7 DAYS', 4, 7, true)
ON CONFLICT ("region") DO UPDATE SET
  "countryName" = EXCLUDED."countryName",
  "currency" = EXCLUDED."currency",
  "symbol" = EXCLUDED."symbol",
  "rateToUsd" = EXCLUDED."rateToUsd",
  "dutyRate" = EXCLUDED."dutyRate",
  "vatRate" = EXCLUDED."vatRate",
  "shippingBase" = EXCLUDED."shippingBase",
  "shippingPerKg" = EXCLUDED."shippingPerKg",
  "etaDays" = EXCLUDED."etaDays",
  "etaDaysMin" = EXCLUDED."etaDaysMin",
  "etaDaysMax" = EXCLUDED."etaDaysMax",
  "isEac" = EXCLUDED."isEac";

INSERT INTO "Product" ("id", "productId", "productLabel", "description", "brand", "variant", "category", "merchantId", "merchantName", "unit", "weight", "minStock", "unitCost", "unitSellingPrice", "commissionPercent", "currentStock", "costingMethod", "isActive", "slug", "image", "hsCode", "originCountry", "variants", "createdAt", "updatedAt")
VALUES
  ('seed-GRN-MAIZE-001', 'GRN-MAIZE-001', 'Maize Flour (Posho)', 'Grade 1 sifted maize flour, milled in Kampala from Ugandan white maize. EAC standard KEBS/UNBS certified. Bulk export packing, moisture <= 13.5%.', 'MERIDIAN MILLS', '25KG BAG', 'GRAINS', 'MCH-MRD-001', 'Meridian Supply Co.', 'BAG', '25KG', 10, 14.1, 18.4, 0, 840, 'fifo', true, 'maize-flour-posho', '/products/maize-flour-posho.png', '1102.20', 'UG', '[{"label":"5KG BAG","priceDelta":-13.5,"weightKg":5},{"label":"25KG BAG","priceDelta":0,"weightKg":25},{"label":"50KG BAG","priceDelta":17.2,"weightKg":50}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-GRN-RICE-002', 'GRN-RICE-002', 'Long-Grain Rice', 'Premium polished long-grain rice, sortex cleaned, broken grain <= 5%. Sourced from Mbale irrigated schemes. Ideal for wholesale and institutional supply.', 'PEARL BASE', '25KG BAG', 'GRAINS', 'MCH-MRD-001', 'Meridian Supply Co.', 'BAG', '25KG', 10, 25.4, 31.8, 0, 460, 'fifo', true, 'long-grain-rice', '/products/long-grain-rice.png', '1006.30', 'UG', '[{"label":"5KG BAG","priceDelta":-25,"weightKg":5},{"label":"25KG BAG","priceDelta":0,"weightKg":25},{"label":"50KG BAG","priceDelta":28.6,"weightKg":50}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-GRN-BEANS-003', 'GRN-BEANS-003', 'Sugar Beans (Rose Coco)', 'Hand-sorted Rose Coco beans from northern Uganda. Uniform red-speckled grade, weevil-free, double poly-lined 25kg export bags.', 'MERIDIAN FARM CO', '25KG BAG', 'GRAINS', 'MCH-MRD-001', 'Meridian Supply Co.', 'BAG', '25KG', 10, 21.8, 27.9, 0, 310, 'fifo', true, 'sugar-beans-rose-coco', '/products/sugar-beans-rose-coco.png', '0713.33', 'UG', '[{"label":"25KG BAG","priceDelta":0,"weightKg":25},{"label":"50KG BAG","priceDelta":26.4,"weightKg":50}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-GRN-SORGH-004', 'GRN-SORGH-004', 'Sorghum', 'Red sorghum, feed and brewery grade, tested aflatoxin-free. Bulk commodity for millers and breweries across the EAC.', 'MERIDIAN FARM CO', '50KG BAG', 'GRAINS', 'MCH-MRD-001', 'Meridian Supply Co.', 'BAG', '50KG', 10, 16.9, 21.6, 0, 520, 'fifo', true, 'sorghum', '/products/sorghum.png', '1007.00', 'UG', '[{"label":"50KG BAG","priceDelta":0,"weightKg":50}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-GRN-WHEAT-005', 'GRN-WHEAT-005', 'Wheat Flour', 'All-purpose baker wheat flour, protein 11.5%. Fortified per EAC standards. Packed in woven poly bags with inner liner.', 'MERIDIAN MILLS', '25KG BAG', 'GRAINS', 'MCH-MRD-001', 'Meridian Supply Co.', 'BAG', '25KG', 10, 18.6, 23.75, 0, 275, 'fifo', true, 'wheat-flour', '/products/wheat-flour.png', '1101.00', 'UG', '[{"label":"5KG BAG","priceDelta":-17.8,"weightKg":5},{"label":"25KG BAG","priceDelta":0,"weightKg":25}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-GRN-MILLET-006', 'GRN-MILLET-006', 'Finger Millet', 'Whole-grain finger millet from Teso sub-region. Sun-dried on tarps, thrice winnowed. High demand for porridge flour processors.', 'MERIDIAN FARM CO', '25KG BAG', 'GRAINS', 'MCH-MRD-001', 'Meridian Supply Co.', 'BAG', '25KG', 10, 23.1, 29.4, 0, 180, 'fifo', true, 'finger-millet', '/products/finger-millet.png', '1008.21', 'UG', '[{"label":"25KG BAG","priceDelta":0,"weightKg":25}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-GRN-SOY-007', 'GRN-SOY-007', 'Soybeans', 'Yellow soybeans, oil-crush and feed grade, protein >= 36%. Suitable for oil millers and aquaculture feed producers.', 'MERIDIAN FARM CO', '50KG BAG', 'GRAINS', 'MCH-MRD-001', 'Meridian Supply Co.', 'BAG', '50KG', 10, 26.8, 33.2, 0, 240, 'fifo', true, 'soybeans', '/products/soybeans.png', '1201.90', 'UG', '[{"label":"50KG BAG","priceDelta":0,"weightKg":50}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-HWD-CEM-001', 'HWD-CEM-001', 'Portland Cement', 'CEM II 32.5N Portland cement. Consistent set, regional factory direct. Palletized and shrink-wrapped for cross-border transit.', 'KARUMA', '50KG BAG', 'HARDWARE', 'MCH-MRD-001', 'Meridian Supply Co.', 'BAG', '50KG', 10, 6.55, 8.6, 0, 1500, 'fifo', true, 'portland-cement', '/products/portland-cement.png', '2523.29', 'UG', '[{"label":"25KG BAG","priceDelta":-3.4,"weightKg":25},{"label":"50KG BAG","priceDelta":0,"weightKg":50}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-HWD-ROOF-002', 'HWD-ROOF-002', 'Galvanized Iron Sheets (G.30)', 'Gauge 30 pre-painted galvanized roofing sheets, 3m length, charcoal/black. Corrugated 3V profile. Bundled 10 sheets per strap.', 'ROOFMAX', '3M SHEET', 'HARDWARE', 'MCH-MRD-001', 'Meridian Supply Co.', 'SHEET', '11KG', 10, 11.3, 14.2, 0, 620, 'fifo', true, 'g30-iron-sheets', '/products/g30-iron-sheets.png', '7308.90', 'UG', '[{"label":"2M SHEET","priceDelta":-4.7,"weightKg":7.5},{"label":"3M SHEET","priceDelta":0,"weightKg":11}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-HWD-NAIL-003', 'HWD-NAIL-003', 'Common Nails', 'Wire common nails, 2-4 inch mixed, bright finish. Sold in 25kg export cartons. Also stocked in 5kg retail packs.', 'FORGE & CO', '25KG CARTON', 'HARDWARE', 'MCH-MRD-001', 'Meridian Supply Co.', 'CARTON', '25KG', 10, 20.9, 26.5, 0, 410, 'fifo', true, 'common-nails', '/products/common-nails.png', '7317.00', 'UG', '[{"label":"5KG PACK","priceDelta":-21.2,"weightKg":5},{"label":"10KG PACK","priceDelta":-11.9,"weightKg":10},{"label":"25KG CARTON","priceDelta":0,"weightKg":25}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-HWD-HAMR-004', 'HWD-HAMR-004', 'Claw Hammer 16oz', 'Forged steel claw hammer, 16oz, shock-reducing rubber grip, polished head. Individually hang-tagged retail ready.', 'FORGE & CO', '16OZ', 'HARDWARE', 'MCH-MRD-001', 'Meridian Supply Co.', 'PIECE', '0.65KG', 10, 3.2, 4.4, 0, 900, 'fifo', true, 'claw-hammer-16oz', '/products/claw-hammer-16oz.png', '8205.20', 'UG', '[{"label":"16OZ","priceDelta":0,"weightKg":0.65}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-HWD-WHLB-005', 'HWD-WHLB-005', 'Heavy-Duty Wheelbarrow', '90L seamless steel tray wheelbarrow, 18-gauge tray, 3.50-8 pneumatic wheel, reinforced handles. 150kg rated load.', 'SITEPRO', '90L TRAY', 'HARDWARE', 'MCH-MRD-001', 'Meridian Supply Co.', 'PIECE', '17KG', 10, 21.4, 27.8, 0, 145, 'fifo', true, 'heavy-duty-wheelbarrow', '/products/heavy-duty-wheelbarrow.png', '8716.80', 'UG', '[{"label":"90L TRAY","priceDelta":0,"weightKg":17}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-HWD-LOCK-006', 'HWD-LOCK-006', 'Steel Padlock 50mm', 'Laminated steel padlock, 50mm body, brass cylinder, 3 keys included. Master-cartons of 60 pieces for resellers.', 'IRONCLAD', '50MM', 'HARDWARE', 'MCH-MRD-001', 'Meridian Supply Co.', 'PIECE', '0.4KG', 10, 2.15, 3.1, 0, 2100, 'fifo', true, 'steel-padlock-50mm', '/products/steel-padlock-50mm.png', '8301.10', 'UG', '[{"label":"50MM","priceDelta":0,"weightKg":0.4}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('seed-HWD-SHVL-007', 'HWD-SHVL-007', 'Round Mouth Shovel', 'Round mouth shovel, pressed steel blade with 7-inch socket, hardwood shaft and YD grip. Farm and construction grade.', 'SITEPRO', 'SIZE 2', 'HARDWARE', 'MCH-MRD-001', 'Meridian Supply Co.', 'PIECE', '1.9KG', 10, 4.6, 6.3, 0, 530, 'fifo', true, 'round-mouth-shovel', '/products/round-mouth-shovel.png', '8201.10', 'UG', '[{"label":"SIZE 2","priceDelta":0,"weightKg":1.9}]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("productId") DO UPDATE SET
  "productLabel" = EXCLUDED."productLabel",
  "description" = EXCLUDED."description",
  "brand" = EXCLUDED."brand",
  "variant" = EXCLUDED."variant",
  "category" = EXCLUDED."category",
  "merchantId" = EXCLUDED."merchantId",
  "merchantName" = EXCLUDED."merchantName",
  "unit" = EXCLUDED."unit",
  "weight" = EXCLUDED."weight",
  "minStock" = EXCLUDED."minStock",
  "unitCost" = EXCLUDED."unitCost",
  "unitSellingPrice" = EXCLUDED."unitSellingPrice",
  "commissionPercent" = EXCLUDED."commissionPercent",
  "costingMethod" = EXCLUDED."costingMethod",
  "isActive" = EXCLUDED."isActive",
  "slug" = EXCLUDED."slug",
  "image" = EXCLUDED."image",
  "hsCode" = EXCLUDED."hsCode",
  "originCountry" = EXCLUDED."originCountry",
  "variants" = EXCLUDED."variants",
  "updatedAt" = CURRENT_TIMESTAMP;
