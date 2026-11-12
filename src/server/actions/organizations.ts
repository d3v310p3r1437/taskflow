"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { storage, validateUpload, UPLOAD_PRESETS, storageKeyFromUrl } from "@/lib/storage";
import {
  orgCreateSchema,
  orgUpdateSchema,
  slugify,
} from "@/lib/validators/organizations";
import { zodFieldErrors } from "./types";
import { unitTypes } from "@/db/schema";
import { getDefaultUnitTypeValues } from "@/lib/unit-types-defaults";
import { createDefaultRolesForOrg } from "@/lib/default-roles";
import { createDefaultHolidaysForOrg } from "@/lib/default-holidays";
import { seedBadgesForOrg } from "@/lib/badges/seed";
import type { ActionResult } from "./types";
import { actionErrorMessage, logActionError } from "./types";
import { revokeOrgSessions } from "@/lib/auth/revoke";

// ── Helpers ─────────────────────────────────────────────────

async function clearBrandColorCookie() {
  const jar = await cookies();
  jar.delete("brand_color");
}

// ── Read ────────────────────────────────────────────────────

export async function getOrganizations() {
  const session = await requirePermission("organizations:list");
  const superAdmin = await isSuperAdmin(session.user.id);

  if (superAdmin) {
    return db.select().from(organizations).orderBy(organizations.createdAt);
  }

  const orgId = await getSessionOrgId();
  return db
    .select()
    .from(organizations)
    .where(eq(organizations.id, orgId));
}

/** Minimal org list for super-admin org picker dropdowns. */
export async function getOrganizationsLight() {
  const session = await requirePermission("organizations:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    return db
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgId));
  }
  return db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .orderBy(organizations.name);
}

export async function getOrganizationById(id: string) {
  const session = await requirePermission("organizations:list");
  const superAdmin = await isSuperAdmin(session.user.id);

  const [org] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, id))
    .limit(1);

  if (!org) return null;

  // Org-admin can only access their own org
  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (org.id !== orgId) return null;
  }

  return org;
}

// ── Create ──────────────────────────────────────────────────

export async function createOrganization(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission("organizations:create");

    const raw = {
      name:       formData.get("name") as string,
      registerNo: (formData.get("registerNo") as string) || undefined,
      brandColor: (formData.get("brandColor") as string) || undefined,
      category:   (formData.get("category") as string) || undefined,
      isActive:   formData.get("isActive") === "true",
    };

    const parsed = orgCreateSchema.safeParse({
      ...raw,
      slug: slugify(raw.name ?? ""),
    });
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    // Handle logo upload
    let logoUrl: string | undefined;
    const logoFile = formData.get("logo") as File | null;
    if (logoFile && logoFile.size > 0) {
      // PLAT-002: төрөл/magic bytes/хэмжээ шалгаж, өргөтгөлийг сервер тодорхойлно
      const check = await validateUpload(logoFile, { types: UPLOAD_PRESETS.image });
      if (!check.ok) return { ok: false, error: check.error, fieldErrors: { logo: check.error } };
      const result = await storage.uploadFile(logoFile, "logos", { ext: check.file.ext });
      logoUrl = result.url;
    }

    // Ensure unique slug
    let slug = parsed.data.slug;
    const existing = await db
      .select({ slug: organizations.slug })
      .from(organizations)
      .where(eq(organizations.slug, slug))
      .limit(1);
    if (existing.length > 0) slug = `${slug}-${Date.now()}`;

    const [created] = await db
      .insert(organizations)
      .values({ ...parsed.data, slug, logoUrl, category: parsed.data.category || null })
      .returning({ id: organizations.id });

    // Auto-seed default unit types, roles, and Mongolian public holidays
    await db.insert(unitTypes).values(getDefaultUnitTypeValues(created.id));
    await createDefaultRolesForOrg(created.id);
    await createDefaultHolidaysForOrg(created.id);
    await seedBadgesForOrg(db, created.id);

    revalidatePath("/organizations");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    logActionError("organizations#createOrganization", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Update ──────────────────────────────────────────────────

export async function updateOrganization(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requirePermission("organizations:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    // Ownership check for non-super-admins
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (orgId !== id) {
        return { ok: false, error: "Энэ байгууллагыг засах эрх байхгүй." };
      }
    }

    const [current] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Байгууллага олдсонгүй." };

    const raw = {
      name:       formData.get("name") as string,
      registerNo: (formData.get("registerNo") as string) || undefined,
      brandColor: (formData.get("brandColor") as string) || undefined,
      category:   (formData.get("category") as string) || undefined,
      isActive:   formData.get("isActive") === "true",
    };

    const parsed = orgUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    // Handle logo upload / removal
    let logoUrl = current.logoUrl;
    const logoFile = formData.get("logo") as File | null;
    const removeLogo = formData.get("removeLogo") === "true";

    // PLAT-002: хуучин логог DB шинэчлэгдсэний ДАРАА л устгана (алдаа гарвал хуучин лого хэвээр)
    let oldLogoKey: string | null = null;
    let newLogoKey: string | null = null;
    if (removeLogo && current.logoUrl) {
      oldLogoKey = storageKeyFromUrl(current.logoUrl);
      logoUrl = null;
    } else if (logoFile && logoFile.size > 0) {
      // PLAT-002: төрөл/magic bytes/хэмжээ шалгаж, өргөтгөлийг сервер тодорхойлно
      const check = await validateUpload(logoFile, { types: UPLOAD_PRESETS.image });
      if (!check.ok) return { ok: false, error: check.error, fieldErrors: { logo: check.error } };
      const result = await storage.uploadFile(logoFile, "logos", { ext: check.file.ext });
      newLogoKey = result.key;
      oldLogoKey = storageKeyFromUrl(current.logoUrl);
      logoUrl = result.url;
    }

    const colorChanged = parsed.data.brandColor !== current.brandColor;

    try {
      await db
        .update(organizations)
        .set({ ...parsed.data, logoUrl, category: parsed.data.category || null, updatedAt: new Date() })
        .where(eq(organizations.id, id));
    } catch (err) {
      // DB алдаа → шинээр хуулсан файлыг цэвэрлэж, хуучин логог хэвээр үлдээнэ
      if (newLogoKey) void storage.deleteFile(newLogoKey);
      throw err;
    }
    if (oldLogoKey) void storage.deleteFile(oldLogoKey);

    // Force middleware to re-fetch brand color on next request
    if (colorChanged) await clearBrandColorCookie();

    revalidatePath("/organizations");
    revalidatePath(`/organizations/${id}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("organizations#updateOrganization", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Toggle active ────────────────────────────────────────────

export async function toggleOrganizationActive(
  id: string
): Promise<ActionResult> {
  try {
    const session = await requirePermission("organizations:toggle");
    const superAdmin = await isSuperAdmin(session.user.id);

    if (!superAdmin) {
      return { ok: false, error: "Байгууллагын төлөв өөрчлөх эрх байхгүй." };
    }

    const [current] = await db
      .select({ isActive: organizations.isActive })
      .from(organizations)
      .where(eq(organizations.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Байгууллага олдсонгүй." };

    await db
      .update(organizations)
      .set({ isActive: !current.isActive, updatedAt: new Date() })
      .where(eq(organizations.id, id));
    if (current.isActive) await revokeOrgSessions(id); // deactivated org → its users are signed out (Q-22)

    revalidatePath("/organizations");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("organizations#toggleOrganizationActive", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}
