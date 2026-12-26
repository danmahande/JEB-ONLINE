-- RegionConfig.autoRefresh: whether the live FX refresh may change this
-- region's rateToUsd.
--
-- The owner sets shilling prices in the admin (UGX per kilogram). Those are
-- stored in US dollars, so every live FX refresh used to nudge the shilling
-- price the owner had chosen. UG is the home market: its rate now changes only
-- when the owner changes it in /admin/rates. Every other region keeps
-- refreshing from the live feed exactly as before.
--
-- Additive and safe: the column is NOT NULL with a default, so existing rows
-- get true and the single UPDATE below pins only UG.
--
-- Never applied automatically against production from a sandbox. Deploy with
-- the normal release process (prisma migrate deploy).

ALTER TABLE "RegionConfig" ADD COLUMN "autoRefresh" BOOLEAN NOT NULL DEFAULT true;

UPDATE "RegionConfig"
SET "autoRefresh" = false
WHERE "region" = 'UG';
