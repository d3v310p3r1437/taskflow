import { db } from "@/db";
import { organizations, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { deriveBrandPalette, type BrandPalette } from "@/lib/theme/brand";

export interface OrgBranding {
  name: string;
  logoUrl: string | null;
  /** Per-mode brand colors (THEME_TOKENS §5); null when the org has no (valid) brand color. */
  brand: BrandPalette | null;
}

/** Resolves org name, logo and brand palette for an authenticated user. */
export async function getOrgBrandingByUserId(userId: string): Promise<OrgBranding | null> {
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
      brand: deriveBrandPalette(row.brandColor),
    };
  } catch {
    return null;
  }
}
