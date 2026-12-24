import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site";

/**
 * Public brand identity, in one place.
 *
 * These values used to be hardcoded across the footer, the contact page and all
 * three legal pages as `meridiansupply.co` / `sales@meridiansupply.co`. That
 * domain is published and is not owned by this store, so the live site was
 * advertising a third party as its legal contact and brand address while its
 * own canonicals pointed at localhost.
 *
 * Everything storefront-visible now comes from here:
 *
 *   NEXT_PUBLIC_SITE_URL      — the canonical origin (see src/lib/site.ts)
 *   NEXT_PUBLIC_CONTACT_EMAIL — the address shown to customers
 *
 * Neither is required to build: with no environment set the site renders the
 * deployment's own origin and derives an address from it, which cannot point at
 * a domain the owner does not control.
 */

/** Registrable host of the live deployment, e.g. "jeb-online.vercel.app". */
export const SITE_HOST = (() => {
  try {
    return new URL(SITE_URL).host;
  } catch {
    return SITE_URL.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  }
})();

/** True while the origin is still the local development default. */
const IS_LOCAL_ORIGIN =
  SITE_HOST.startsWith("localhost") || SITE_HOST.startsWith("127.");

export const SITE_NAME = "Jeb Online";

/**
 * Where customer email goes.
 *
 * Precedence: NEXT_PUBLIC_CONTACT_EMAIL, then an address on the deployment's
 * own host. A localhost origin would produce `sales@localhost:3000`, which is
 * worse than useless in a legal page, so it falls back to a clearly-fake
 * address instead of something that looks real.
 */
export const CONTACT_EMAIL =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim().toLowerCase() ||
  (IS_LOCAL_ORIGIN ? "sales@example.com" : `sales@${SITE_HOST}`);

/**
 * The host to print as the site's own name in prose. A `*.vercel.app` preview
 * host is still a real, controlled address, so this is honest while a custom
 * domain is being arranged — and it changes automatically once
 * NEXT_PUBLIC_SITE_URL points at one.
 */
export const SITE_DISPLAY_DOMAIN = SITE_HOST;

export const contactMailto = `mailto:${CONTACT_EMAIL}`;

/* ── Optional footer contact blocks ──────────────────────────────────
   Every value ships EMPTY: nothing renders until the owner fills it in
   (same rule as the rest of the footer — nothing is invented). Each one
   can be set with a NEXT_PUBLIC_* environment variable at build time; a
   missing or blank variable simply keeps the block hidden. */

// TODO(owner): public phone number in international format, e.g. "+256 700 000 000".
export const CONTACT_PHONE =
  process.env.NEXT_PUBLIC_CONTACT_PHONE?.trim() || "";

// TODO(owner): WhatsApp number, digits only in international format, e.g. "256700000000".
export const CONTACT_WHATSAPP =
  process.env.NEXT_PUBLIC_CONTACT_WHATSAPP?.trim() || "";

// TODO(owner): business address as it should be printed, e.g. "Plot 12, Kampala Road, Kampala".
export const BUSINESS_ADDRESS =
  process.env.NEXT_PUBLIC_BUSINESS_ADDRESS?.trim() || "";

export type BusinessHoursRow = { label: string; value: string };

// TODO(owner): opening hours rows, e.g. [{"label":"Mon–Fri","value":"8:00–18:00"}],
// via NEXT_PUBLIC_BUSINESS_HOURS as JSON. Unparsable input hides the block.
export const BUSINESS_HOURS: BusinessHoursRow[] = (() => {
  const raw = process.env.NEXT_PUBLIC_BUSINESS_HOURS?.trim();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (row): row is BusinessHoursRow =>
        typeof row === "object" &&
        row !== null &&
        typeof (row as BusinessHoursRow).label === "string" &&
        typeof (row as BusinessHoursRow).value === "string"
    );
  } catch {
    return [];
  }
})();

export type SocialLink = { label: string; href: string };

// TODO(owner): social profiles, e.g. [{"label":"Facebook","href":"https://…"}],
// via NEXT_PUBLIC_SOCIAL_LINKS as JSON. Empty = no buttons rendered.
export const SOCIAL_LINKS: SocialLink[] = (() => {
  const raw = process.env.NEXT_PUBLIC_SOCIAL_LINKS?.trim();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (link): link is SocialLink =>
        typeof link === "object" &&
        link !== null &&
        typeof (link as SocialLink).label === "string" &&
        typeof (link as SocialLink).href === "string"
    );
  } catch {
    return [];
  }
})();

// TODO(owner): point at a dedicated footer photo by setting
// NEXT_PUBLIC_FOOTER_BG_SRC; defaults to the hero warehouse shot.
export const FOOTER_BG_SRC =
  process.env.NEXT_PUBLIC_FOOTER_BG_SRC?.trim() || "/products/__hero.jpg";

/** One rendered contact block. The email block is always present. */
export type ContactBlock =
  | { kind: "email" }
  | { kind: "phone"; value: string }
  | { kind: "whatsapp"; value: string }
  | { kind: "address"; value: string }
  | { kind: "hours"; rows: BusinessHoursRow[] };

export type ContactConfig = {
  phone?: string;
  whatsapp?: string;
  address?: string;
  hours?: BusinessHoursRow[];
};

/** The footer's honesty rule, as a function: only blocks the owner has
    actually filled in are returned — the email block always, every
    optional block only when its value is non-empty. */
export function visibleContactItems(config: ContactConfig): ContactBlock[] {
  const items: ContactBlock[] = [{ kind: "email" }];
  const phone = config.phone?.trim();
  if (phone) items.push({ kind: "phone", value: phone });
  const whatsapp = config.whatsapp?.trim();
  if (whatsapp) items.push({ kind: "whatsapp", value: whatsapp });
  const address = config.address?.trim();
  if (address) items.push({ kind: "address", value: address });
  if (config.hours && config.hours.length > 0) {
    items.push({ kind: "hours", rows: config.hours });
  }
  return items;
}

/**
 * Metadata shared by the pages that opt out of the storefront chrome choices.
 * Kept tiny on purpose: only the canonical origin matters for the legal pages.
 */
export function legalPageMetadata(title: string): Metadata {
  return { title, metadataBase: new URL(SITE_URL) };
}
