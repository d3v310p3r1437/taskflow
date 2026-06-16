"use server";

import { revalidatePath } from "next/cache";
import { eq, and, gte, lte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { publicHolidays, annualLeaveRequests } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";
import { countWorkDays } from "@/lib/utils/leave-entitlement";
import { addPublicHolidaySchema, replacePublicHolidaySchema } from "@/lib/validators/public-holidays";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Баярын өдөр өөрчлөгдсөнд амралтын work_days дахин тооцоолох ──

async function recalcLeaveWorkDays(orgId: string): Promise<void> {
  const requests = await db
    .select({
      id:        annualLeaveRequests.id,
      startDate: annualLeaveRequests.startDate,
      endDate:   annualLeaveRequests.endDate,
      workDays:  annualLeaveRequests.workDays,
    })
    .from(annualLeaveRequests)
    .where(and(
      eq(annualLeaveRequests.organizationId, orgId),
      inArray(annualLeaveRequests.status, ["approved", "pending"]),
    ));

  if (requests.length === 0) return;

  // Шаардлагатай жилүүдэд баярын өдрүүдийг нэгтгэж fetch хийнэ
  const years = [...new Set(requests.map((r) => parseInt(r.startDate.slice(0, 4), 10)))];
  const holidayEntries = await Promise.all(
    years.map(async (y) => {
      const rows = await db
        .select({ holidayDate: publicHolidays.holidayDate })
        .from(publicHolidays)
        .where(and(
          eq(publicHolidays.organizationId, orgId),
          gte(publicHolidays.holidayDate, `${y}-01-01`),
          lte(publicHolidays.holidayDate, `${y}-12-31`),
        ));
      return [y, new Set(rows.map((r) => r.holidayDate))] as [number, Set<string>];
    }),
  );
  const holidayByYear = new Map(holidayEntries);

  // Өөрчлөгдсөн мөрүүдийг л шинэчилнэ
  await Promise.all(
    requests.map(async (req) => {
      const y        = parseInt(req.startDate.slice(0, 4), 10);
      const holidays = holidayByYear.get(y) ?? new Set<string>();
      const newDays  = countWorkDays(
        new Date(req.startDate + "T00:00:00"),
        new Date(req.endDate   + "T00:00:00"),
        holidays,
      );
      if (newDays !== req.workDays) {
        await db
          .update(annualLeaveRequests)
          .set({ workDays: newDays, updatedAt: new Date() })
          .where(eq(annualLeaveRequests.id, req.id));
      }
    }),
  );
}

function revalidateLeavePages() {
  revalidatePath("/leave");
  revalidatePath("/leave/requests");
  revalidatePath("/leave/balances");
  revalidatePath("/leave/calendar");
  revalidatePath("/leave/holidays");
}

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

function dateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const cur = new Date(startDate + "T00:00:00Z");
  const end = new Date(endDate   + "T00:00:00Z");
  while (cur <= end) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export async function addPublicHoliday(
  input: unknown,
): Promise<ActionResult<{ added: number }>> {
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  if (!orgId && !superAdmin) return { ok: false, error: "Байгууллага тодорхойгүй." };

  const parsed = addPublicHolidaySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { startDate, endDate, name } = parsed.data;
  const effectiveOrgId = orgId!;
  const dates = dateRange(startDate, endDate);

  const rows = dates.map((d) => ({
    organizationId: effectiveOrgId,
    holidayDate:    d,
    name,
    createdBy:      session.user.id,
  }));

  const result = await db
    .insert(publicHolidays)
    .values(rows)
    .onConflictDoNothing()
    .returning({ id: publicHolidays.id });

  await recalcLeaveWorkDays(effectiveOrgId);
  revalidateLeavePages();
  return { ok: true, data: { added: result.length } };
}

export async function replacePublicHoliday(input: unknown): Promise<ActionResult<{ added: number }>> {
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  if (!orgId && !superAdmin) return { ok: false, error: "Байгууллага тодорхойгүй." };

  const parsed = replacePublicHolidaySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { ids, startDate, endDate, name } = parsed.data;
  const effectiveOrgId = orgId!;
  const newDates = dateRange(startDate, endDate);

  const inserted = await db.transaction(async (tx) => {
    // Хуучин мөрүүдийг устга
    await tx
      .delete(publicHolidays)
      .where(
        orgId
          ? and(inArray(publicHolidays.id, ids), eq(publicHolidays.organizationId, orgId))
          : inArray(publicHolidays.id, ids),
      );

    // Шинэ огноонуудыг оруул
    const rows = newDates.map((d) => ({
      organizationId: effectiveOrgId,
      holidayDate:    d,
      name,
      createdBy:      session.user.id,
    }));
    return tx
      .insert(publicHolidays)
      .values(rows)
      .onConflictDoNothing()
      .returning({ id: publicHolidays.id });
  });

  await recalcLeaveWorkDays(effectiveOrgId);
  revalidateLeavePages();
  return { ok: true, data: { added: inserted.length } };
}

export async function deletePublicHoliday(id: string): Promise<ActionResult> {
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  // Устгахаас өмнө org-ийг тодорхойлно (recalc-д хэрэгтэй)
  const [existing] = await db
    .select({ organizationId: publicHolidays.organizationId })
    .from(publicHolidays)
    .where(
      orgId
        ? and(eq(publicHolidays.id, id), eq(publicHolidays.organizationId, orgId))
        : eq(publicHolidays.id, id),
    )
    .limit(1);

  if (!existing) return { ok: false, error: "Баяр олдсонгүй." };

  await db
    .delete(publicHolidays)
    .where(eq(publicHolidays.id, id));

  await recalcLeaveWorkDays(existing.organizationId);
  revalidateLeavePages();
  return { ok: true, data: undefined };
}

export async function deletePublicHolidays(ids: string[]): Promise<ActionResult> {
  if (ids.length === 0) return { ok: true, data: undefined };

  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  // Устгахаас өмнө org-ийг тодорхойлно
  const [existing] = await db
    .select({ organizationId: publicHolidays.organizationId })
    .from(publicHolidays)
    .where(inArray(publicHolidays.id, ids))
    .limit(1);

  await db
    .delete(publicHolidays)
    .where(
      orgId
        ? and(inArray(publicHolidays.id, ids), eq(publicHolidays.organizationId, orgId))
        : inArray(publicHolidays.id, ids),
    );

  if (existing) {
    await recalcLeaveWorkDays(existing.organizationId);
  }
  revalidateLeavePages();
  return { ok: true, data: undefined };
}
