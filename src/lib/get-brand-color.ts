import { db } from "@/db";
import { organizations, sessions } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function getBrandColor(sessionToken: string | undefined): Promise<string | null> {
  if (!sessionToken) return null;
  try {
    const [session] = await db
      .select({ organizationId: sessions.organizationId })
      .from(sessions)
      .where(eq(sessions.token, sessionToken))
      .limit(1);

    if (!session?.organizationId) return null;

    const [org] = await db
      .select({ brandColor: organizations.brandColor })
      .from(organizations)
      .where(eq(organizations.id, session.organizationId))
      .limit(1);

    return org?.brandColor ?? null;
  } catch {
    return null;
  }
}
