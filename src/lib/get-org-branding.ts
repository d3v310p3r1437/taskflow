import { db } from "@/db";
import { organizations, sessions } from "@/db/schema";
import { eq } from "drizzle-orm";

export interface OrgBranding {
  name: string;
  logoUrl: string | null;
  /** HSL components string e.g. "217 91% 60%" — ready for var(--brand-accent) */
  brandAccentHsl: string | null;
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

export async function getOrgBranding(
  sessionToken: string | undefined
): Promise<OrgBranding | null> {
  if (!sessionToken) return null;
  try {
    const [session] = await db
      .select({ organizationId: sessions.organizationId })
      .from(sessions)
      .where(eq(sessions.token, sessionToken))
      .limit(1);

    if (!session?.organizationId) return null;

    const [org] = await db
      .select({
        name: organizations.name,
        logoUrl: organizations.logoUrl,
        brandColor: organizations.brandColor,
      })
      .from(organizations)
      .where(eq(organizations.id, session.organizationId))
      .limit(1);

    if (!org) return null;

    return {
      name: org.name,
      logoUrl: org.logoUrl ?? null,
      brandAccentHsl: org.brandColor ? hexToHslComponents(org.brandColor) : null,
    };
  } catch {
    return null;
  }
}
