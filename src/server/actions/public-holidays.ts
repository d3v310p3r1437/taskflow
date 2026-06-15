"use server";

import { revalidatePath } from "next/cache";
import { eq, and, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { publicHolidays } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";
import { addPublicHolidaySchema } from "@/lib/validators/public-holidays";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

export type PublicHolidayRow = {
  id:          string;
  holidayDate: string;
  name:        string;
};

export async function getPublicHolidays(year?: number): Promise<PublicHolidayRow[]> {
  const session    = await requirePermission("hr:read");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const y         = year ?? new Date().getFullYear();
  const yearStart = `${y}-01-01`;
  const yearEnd   = `${y}-12-31`;

  return db
    .select({ id: publicHolidays.id, holidayDate: publicHolidays.holidayDate, name: publicHolidays.name })
    .from(publicHolidays)
    .where(and(
      orgId ? eq(publicHolidays.organizationId, orgId) : undefined,
      gte(publicHolidays.holidayDate, yearStart),
      lte(publicHolidays.holidayDate, yearEnd),
    ))
    .orderBy(publicHolidays.holidayDate);
}

export async function addPublicHoliday(input: unknown): Promise<ActionResult> {
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  if (!orgId && !superAdmin) return { ok: false, error: "Байгууллага тодорхойгүй." };

  const parsed = addPublicHolidaySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { holidayDate, name } = parsed.data;

  const effectiveOrgId = orgId!;

  try {
    await db.insert(publicHolidays).values({
      organizationId: effectiveOrgId,
      holidayDate,
      name,
      createdBy: session.user.id,
    });
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err && (err as { code: string }).code === "23505") {
      return { ok: false, error: "Тухайн огноонд аль хэдийн баяр бүртгэлтэй байна." };
    }
    throw err;
  }

  revalidatePath("/leave/holidays");
  return { ok: true, data: undefined };
}

export async function deletePublicHoliday(id: string): Promise<ActionResult> {
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const [row] = await db
    .select({ id: publicHolidays.id, organizationId: publicHolidays.organizationId })
    .from(publicHolidays)
    .where(eq(publicHolidays.id, id))
    .limit(1);

  if (!row) return { ok: false, error: "Баяр олдсонгүй." };
  if (orgId && row.organizationId !== orgId) return { ok: false, error: "Эрх байхгүй." };

  await db.delete(publicHolidays).where(eq(publicHolidays.id, id));

  revalidatePath("/leave/holidays");
  return { ok: true, data: undefined };
}
