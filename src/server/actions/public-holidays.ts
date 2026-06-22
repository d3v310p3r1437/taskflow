"use server";

import { revalidatePath } from "next/cache";
import { eq, and, gte, lte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { publicHolidays, annualLeaveRequests } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";
import { addWorkDays, countWorkDays, toLocalDateStr } from "@/lib/utils/leave-entitlement";
import { addPublicHolidaySchema, replacePublicHolidaySchema } from "@/lib/validators/public-holidays";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Баярын өдөр өөрчлөгдсөнд амралтын end_date дахин тооцоолох ──
// work_days ТОГТМОЛ; баяр өөрчлөгдөхөд end_date хойшилно/урагшилна.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function recalcLeaveEndDate(orgId: string, client: any = db): Promise<void> {
  const requests = await client
    .select({
      id:              annualLeaveRequests.id,
      startDate:       annualLeaveRequests.startDate,
      endDate:         annualLeaveRequests.endDate,
      workDays:        annualLeaveRequests.workDays,
      earlyTerminated: annualLeaveRequests.earlyTerminated,
    })
    .from(annualLeaveRequests)
    .where(and(
      eq(annualLeaveRequests.organizationId, orgId),
      inArray(annualLeaveRequests.status, ["approved", "pending"]),
    ));

  if (requests.length === 0) return;

  const years: number[] = [...new Set<number>(requests.map((r: { startDate: string }) => parseInt(r.startDate.slice(0, 4), 10)))];
  const holidayEntries = await Promise.all(
    years.map(async (y: number) => {
      const rows = await client
        .select({ holidayDate: publicHolidays.holidayDate })
        .from(publicHolidays)
        .where(and(
          eq(publicHolidays.organizationId, orgId),
          gte(publicHolidays.holidayDate, `${y}-01-01`),
          lte(publicHolidays.holidayDate, `${y}-12-31`),
        ));
      return [y, new Set(rows.map((r: { holidayDate: string }) => r.holidayDate))] as [number, Set<string>];
    }),
  );
  const holidayByYear = new Map(holidayEntries);

  // Process in chunks to avoid exhausting the connection pool on large datasets
  const CHUNK = 20;
  for (let i = 0; i < requests.length; i += CHUNK) {
    await Promise.all(
      requests.slice(i, i + CHUNK).map(async (req: { id: string; startDate: string; endDate: string; workDays: number; earlyTerminated: boolean }) => {
        const startYear = parseInt(req.startDate.slice(0, 4), 10);
        const holidays  = holidayByYear.get(startYear) ?? new Set<string>();

        if (req.earlyTerminated) {
          const newWorkDays = countWorkDays(
            new Date(req.startDate + "T00:00:00"),
            new Date(req.endDate   + "T00:00:00"),
            holidays,
          );
          if (newWorkDays !== req.workDays) {
            await client
              .update(annualLeaveRequests)
              .set({ workDays: newWorkDays, updatedAt: new Date() })
              .where(eq(annualLeaveRequests.id, req.id));
          }
          return;
        }

        const newEnd     = addWorkDays(new Date(req.startDate + "T00:00:00"), req.workDays, holidays);
        const newEndDate = toLocalDateStr(newEnd);

        if (parseInt(newEndDate.slice(0, 4), 10) !== startYear) return;

        if (newEndDate !== req.endDate) {
          await client
            .update(annualLeaveRequests)
            .set({ endDate: newEndDate, updatedAt: new Date() })
            .where(eq(annualLeaveRequests.id, req.id));
        }
      }),
    );
  }
}

function revalidateLeavePages() {
  revalidatePath("/leave", "layout");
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

  const result = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(publicHolidays)
      .values(rows)
      .onConflictDoNothing()
      .returning({ id: publicHolidays.id });
    await recalcLeaveEndDate(effectiveOrgId, tx);
    return inserted;
  });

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
    await tx
      .delete(publicHolidays)
      .where(
        orgId
          ? and(inArray(publicHolidays.id, ids), eq(publicHolidays.organizationId, orgId))
          : inArray(publicHolidays.id, ids),
      );

    const rows = newDates.map((d) => ({
      organizationId: effectiveOrgId,
      holidayDate:    d,
      name,
      createdBy:      session.user.id,
    }));
    const result = await tx
      .insert(publicHolidays)
      .values(rows)
      .onConflictDoNothing()
      .returning({ id: publicHolidays.id });
    await recalcLeaveEndDate(effectiveOrgId, tx);
    return result;
  });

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

  await db.transaction(async (tx) => {
    await tx.delete(publicHolidays).where(eq(publicHolidays.id, id));
    await recalcLeaveEndDate(existing.organizationId, tx);
  });

  revalidateLeavePages();
  return { ok: true, data: undefined };
}

export async function deletePublicHolidays(ids: string[]): Promise<ActionResult> {
  if (ids.length === 0) return { ok: true, data: undefined };

  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  // Устгахаас өмнө бүх нөлөөлсөн org-ийг тодорхойлно (super-admin олон org-ийн баяр нэгэн зэрэг устгаж болно)
  const existingOrgs = await db
    .select({ organizationId: publicHolidays.organizationId })
    .from(publicHolidays)
    .where(inArray(publicHolidays.id, ids));
  const affectedOrgIds = [...new Set(existingOrgs.map((r) => r.organizationId))];

  await db.transaction(async (tx) => {
    await tx
      .delete(publicHolidays)
      .where(
        orgId
          ? and(inArray(publicHolidays.id, ids), eq(publicHolidays.organizationId, orgId))
          : inArray(publicHolidays.id, ids),
      );
    await Promise.all(affectedOrgIds.map((oid) => recalcLeaveEndDate(oid, tx)));
  });

  revalidateLeavePages();
  return { ok: true, data: undefined };
}
