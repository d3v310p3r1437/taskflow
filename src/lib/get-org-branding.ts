import { db } from "@/db";
import { organizations, sessions, users } from "@/db/schema";
import { eq } from "drizzle-orm";

export interface OrgBranding {
  name: string;
  logoUrl: string | null;
  /** HSL components string e.g. "217 91% 60%" — ready for --brand-accent CSS var */
  brandAccentHsl: string | null;
  /** Auto-computed foreground for contrast on brandAccentHsl (white or near-black) */
  brandForegroundHsl: string | null;
}

/** WCAG relative luminance (0=black, 1=white) for a hex color. */
function hexLuminance(hex: string): number {
  const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const r = toLinear(parseInt(hex.slice(1, 3), 16) / 255);
  const g = toLinear(parseInt(hex.slice(3, 5), 16) / 255);
  const b = toLinear(parseInt(hex.slice(5, 7), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Returns HSL foreground string that passes WCAG AA on the given brand color. */
function computeForeground(hex: string): string {
  return hexLuminance(hex) > 0.4 ? "224 20% 10%" : "0 0% 100%";
}

/** Converts a 6-digit hex color (#rrggbb) to CSS HSL component string "H S% L%". */
function hexToHslComponents(hex: string): string | null {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }

  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

/**
 * Resolves org branding from a session token.
 * Joins sessions → users → organizations (sessions.organizationId is never set by Better-Auth,
 * so we always go through users.organizationId).
 */
export async function getOrgBranding(
  sessionToken: string | undefined
): Promise<OrgBranding | null> {
  if (!sessionToken) return null;
  try {
    const [row] = await db
      .select({
        name: organizations.name,
        logoUrl: organizations.logoUrl,
        brandColor: organizations.brandColor,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .innerJoin(organizations, eq(users.organizationId, organizations.id))
      .where(eq(sessions.token, sessionToken))
      .limit(1);

    if (!row) return null;

    return {
      name: row.name,
      logoUrl: row.logoUrl ?? null,
      brandAccentHsl: row.brandColor ? hexToHslComponents(row.brandColor) : null,
      brandForegroundHsl: row.brandColor ? computeForeground(row.brandColor) : null,
    };
  } catch {
    return null;
  }
}

/**
 * Resolves org branding directly from a user ID.
 * Use this when the authenticated session is already available (no cookie lookup needed).
 */
export async function getOrgBrandingByUserId(
  userId: string
): Promise<OrgBranding | null> {
  try {
    const [row] = await db
      .select({
        name: organizations.name,
        logoUrl: organizations.logoUrl,
        brandColor: organizations.brandColor,
      })
      .from(users)
      .innerJoin(organizations, eq(users.organizationId, organizations.id))
      .where(eq(users.id, userId))
      .limit(1);

    if (!row) return null;

    return {
      name: row.name,
      logoUrl: row.logoUrl ?? null,
      brandAccentHsl: row.brandColor ? hexToHslComponents(row.brandColor) : null,
      brandForegroundHsl: row.brandColor ? computeForeground(row.brandColor) : null,
    };
  } catch {
    return null;
  }
}
