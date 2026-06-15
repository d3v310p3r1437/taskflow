"use server";

import { revalidatePath } from "next/cache";
import { eq, and, desc, gte, lte, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  annualLeaveRequests,
  employeeProfiles,
  employmentHistory,
  employeeAppointments,
  users,
} from "@/db/schema";
import { requireSession, requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { calcServiceDuration } from "@/lib/utils/service-duration";
import { calcLeaveEntitlement, countWorkDays, type WorkCondition } from "@/lib/utils/leave-entitlement";
import { requestLeaveSchema, rejectLeaveSchema } from "@/lib/validators/annual-leave";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────────

export type LeaveEntitlementInfo = {
  entitlementDays:   number;
  usedDays:          number;
  pendingDays:       number;
  remainingDays:     number;
  serviceYears:      number;
  workCondition:     string;
  isDisabledOrMinor: boolean;
  leaveExtraDays:    number;
};

export type LeaveRequestRow = {
  id:          string;
  startDate:   string;
  endDate:     string;
  workDays:    number;
  reason:      string | null;
  status:      string;
  reviewNote:  string | null;
  reviewedAt:  Date | null;
  createdAt:   Date;
  employeeLastName?:  string | null;
  employeeFirstName?: string | null;
  employeeId?:        string;
  reviewerLastName?:  string | null;
  reviewerFirstName?: string | null;
};

// ── Helpers ───────────────────────────────────────────────────────

async function resolveMyProfile(userId: string) {
  const [row] = await db
    .select({
      id:                employeeProfiles.id,
      organizationId:    employeeProfiles.organizationId,
      workCondition:     employeeProfiles.workCondition,
      leaveExtraDays:    employeeProfiles.leaveExtraDays,
      isDisabledOrMinor: employeeProfiles.isDisabledOrMinor,
    })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.userId, userId))
    .limit(1);
  return row ?? null;
}

async function calcServiceYears(profileId: string): Promise<number> {
  const [historyRows, aptRows] = await Promise.all([
    db.select({
      startDate:        employmentHistory.startDate,
      endDate:          employmentHistory.endDate,
      isCurrent:        employmentHistory.isCurrent,
      isInternal:       employmentHistory.isInternal,
      positionCategory: employmentHistory.positionCategory,
    }).from(employmentHistory).where(eq(employmentHistory.employeeId, profileId)),
    db.select({
      appointedDate:      employeeAppointments.appointedDate,
      endDate:            employeeAppointments.endDate,
      isCurrent:          employeeAppointments.isCurrent,
      appointmentSubtype: employeeAppointments.appointmentSubtype,
    }).from(employeeAppointments).where(eq(employeeAppointments.employeeId, profileId)),
  ]);
  const dur = calcServiceDuration(historyRows, aptRows);
  return Math.floor(dur.totalServiceMonths / 12);
}

/** Тухайн жилийн approved + pending хүсэлтийн ажлын өдрийн нийлбэр. */
async function getYearUsage(profileId: string, year: number) {
  const yearStart = `${year}-01-01`;
  const yearEnd   = `${year}-12-31`;

  const rows = await db
    .select({
      status:   annualLeaveRequests.status,
      workDays: annualLeaveRequests.workDays,
    })
    .from(annualLeaveRequests)
    .where(
      and(
        eq(annualLeaveRequests.employeeId, profileId),
        gte(annualLeaveRequests.startDate, yearStart),
        lte(annualLeaveRequests.startDate, yearEnd),
        inArray(annualLeaveRequests.status, ["approved", "pending"]),
      )
    );

  let usedDays    = 0;
  let pendingDays = 0;
  for (const r of rows) {
    if (r.status === "approved") usedDays    += r.workDays;
    else                         pendingDays += r.workDays;
  }
  return { usedDays, pendingDays };
}

// ── Read actions ──────────────────────────────────────────────────

export async function getMyLeaveEntitlement(): Promise<LeaveEntitlementInfo> {
  const session = await requireSession();
  const profile = await resolveMyProfile(session.user.id);
  if (!profile) {
    return {
      entitlementDays: 0, usedDays: 0, pendingDays: 0, remainingDays: 0,
      serviceYears: 0, workCondition: "normal", isDisabledOrMinor: false, leaveExtraDays: 0,
    };
  }

  const [serviceYears, { usedDays, pendingDays }] = await Promise.all([
    calcServiceYears(profile.id),
    getYearUsage(profile.id, new Date().getFullYear()),
  ]);

  const entitlementDays = calcLeaveEntitlement(
    serviceYears,
    (profile.workCondition ?? "normal") as WorkCondition,
    profile.isDisabledOrMinor ?? false,
    profile.leaveExtraDays ?? 0,
  );

  return {
    entitlementDays,
    usedDays,
    pendingDays,
    remainingDays:     Math.max(0, entitlementDays - usedDays - pendingDays),
    serviceYears,
    workCondition:     profile.workCondition ?? "normal",
    isDisabledOrMinor: profile.isDisabledOrMinor ?? false,
    leaveExtraDays:    profile.leaveExtraDays ?? 0,
  };
}

export async function getMyLeaveRequests(): Promise<LeaveRequestRow[]> {
  const session = await requireSession();
  const profile = await resolveMyProfile(session.user.id);
  if (!profile) return [];

  return db
    .select({
      id:         annualLeaveRequests.id,
      startDate:  annualLeaveRequests.startDate,
      endDate:    annualLeaveRequests.endDate,
      workDays:   annualLeaveRequests.workDays,
      reason:     annualLeaveRequests.reason,
      status:     annualLeaveRequests.status,
      reviewNote: annualLeaveRequests.reviewNote,
      reviewedAt: annualLeaveRequests.reviewedAt,
      createdAt:  annualLeaveRequests.createdAt,
    })
    .from(annualLeaveRequests)
    .where(eq(annualLeaveRequests.employeeId, profile.id))
    .orderBy(desc(annualLeaveRequests.createdAt));
}

export async function listLeaveRequests(statusFilter?: string): Promise<LeaveRequestRow[]> {
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const conditions = [];
  if (orgId) conditions.push(eq(annualLeaveRequests.organizationId, orgId));
  if (statusFilter) conditions.push(eq(annualLeaveRequests.status, statusFilter));

  const requestRows = await db
    .select({
      id:             annualLeaveRequests.id,
      employeeId:     annualLeaveRequests.employeeId,
      startDate:      annualLeaveRequests.startDate,
      endDate:        annualLeaveRequests.endDate,
      workDays:       annualLeaveRequests.workDays,
      reason:         annualLeaveRequests.reason,
      status:         annualLeaveRequests.status,
      reviewedBy:     annualLeaveRequests.reviewedBy,
      reviewNote:     annualLeaveRequests.reviewNote,
      reviewedAt:     annualLeaveRequests.reviewedAt,
      createdAt:      annualLeaveRequests.createdAt,
      organizationId: annualLeaveRequests.organizationId,
      requestedBy:    annualLeaveRequests.requestedBy,
    })
    .from(annualLeaveRequests)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(annualLeaveRequests.createdAt));

  if (requestRows.length === 0) return [];

  // Collect user IDs to fetch names in one query
  const userIds = new Set<string>();
  for (const r of requestRows) {
    userIds.add(r.requestedBy);
    if (r.reviewedBy) userIds.add(r.reviewedBy);
  }

  const userRows = await db
    .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
    .from(users)
    .where(inArray(users.id, [...userIds]));

  const userMap = new Map(userRows.map(u => [u.id, u]));

  // Resolve employee profile → userId
  const profileIds = [...new Set(requestRows.map(r => r.employeeId))];
  const profileRows = await db
    .select({ id: employeeProfiles.id, userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(inArray(employeeProfiles.id, profileIds));

  const profileToUser = new Map(profileRows.map(p => [p.id, p.userId]));

  return requestRows.map(r => {
    const empUserId = profileToUser.get(r.employeeId);
    const empUser   = empUserId ? userMap.get(empUserId) : undefined;
    const reviewer  = r.reviewedBy ? userMap.get(r.reviewedBy) : undefined;
    return {
      id:                 r.id,
      startDate:          r.startDate,
      endDate:            r.endDate,
      workDays:           r.workDays,
      reason:             r.reason,
      status:             r.status,
      reviewNote:         r.reviewNote,
      reviewedAt:         r.reviewedAt,
      createdAt:          r.createdAt,
      employeeId:         r.employeeId,
      employeeLastName:   empUser?.lastName ?? null,
      employeeFirstName:  empUser?.firstName ?? null,
      reviewerLastName:   reviewer?.lastName ?? null,
      reviewerFirstName:  reviewer?.firstName ?? null,
    };
  });
}

// ── Write actions ─────────────────────────────────────────────────

export async function requestLeave(input: unknown): Promise<ActionResult> {
  const session = await requireSession();
  const profile = await resolveMyProfile(session.user.id);
  if (!profile) {
    return { ok: false, error: "Ажилтны профайл олдсонгүй. HR-тэй холбогдоно уу." };
  }

  const parsed = requestLeaveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { startDate, endDate, reason } = parsed.data;
  const start    = new Date(startDate + "T00:00:00");
  const end      = new Date(endDate   + "T00:00:00");
  const workDays = countWorkDays(start, end);

  if (workDays <= 0) {
    return { ok: false, error: "Сонгосон хугацаанд ажлын өдөр байхгүй байна. (Баярын болон амралтын өдрүүд хасагдана.)" };
  }

  const year = start.getFullYear();
  const serviceYears = await calcServiceYears(profile.id);
  const entitlementDays = calcLeaveEntitlement(
    serviceYears,
    (profile.workCondition ?? "normal") as WorkCondition,
    profile.isDisabledOrMinor ?? false,
    profile.leaveExtraDays ?? 0,
  );

  // Approved + pending + шинэ хүсэлт хамт тооцож хэтрэхийг transaction дотор шалгана (TOCTOU хамгаалалт)
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select({ status: annualLeaveRequests.status, workDays: annualLeaveRequests.workDays })
        .from(annualLeaveRequests)
        .where(
          and(
            eq(annualLeaveRequests.employeeId, profile.id),
            gte(annualLeaveRequests.startDate, `${year}-01-01`),
            lte(annualLeaveRequests.startDate, `${year}-12-31`),
            inArray(annualLeaveRequests.status, ["approved", "pending"]),
          )
        );

      let usedDays = 0; let pendingDays = 0;
      for (const r of rows) {
        if (r.status === "approved") usedDays    += r.workDays;
        else                         pendingDays += r.workDays;
      }

      if (usedDays + pendingDays + workDays > entitlementDays) {
        const available = Math.max(0, entitlementDays - usedDays - pendingDays);
        throw new Error(`OVER_LIMIT:${available}`);
      }

      await tx.insert(annualLeaveRequests).values({
        organizationId: profile.organizationId,
        employeeId:     profile.id,
        requestedBy:    session.user.id,
        startDate,
        endDate,
        workDays,
        reason: reason ?? null,
        status: "pending",
      });
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("OVER_LIMIT:")) {
      const available = msg.split(":")[1];
      return {
        ok: false,
        error: `Үлдэгдэл амралтын эрх хүрэлцэхгүй байна. Боломжтой: ${available} өдөр (pending хүсэлт оролцуулан), хүссэн: ${workDays} өдөр.`,
      };
    }
    throw err;
  }

  revalidatePath("/leave");
  revalidatePath("/leave/requests");
  return { ok: true, data: undefined };
}

export async function approveLeaveRequest(id: string): Promise<ActionResult> {
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const [req] = await db
    .select({
      id:             annualLeaveRequests.id,
      organizationId: annualLeaveRequests.organizationId,
      employeeId:     annualLeaveRequests.employeeId,
      startDate:      annualLeaveRequests.startDate,
      workDays:       annualLeaveRequests.workDays,
      status:         annualLeaveRequests.status,
    })
    .from(annualLeaveRequests)
    .where(eq(annualLeaveRequests.id, id))
    .limit(1);

  if (!req) return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (orgId && req.organizationId !== orgId) return { ok: false, error: "Эрх байхгүй." };
  if (req.status !== "pending") return { ok: false, error: "Зөвхөн хүлээгдэж буй хүсэлтийг батлах боломжтой." };

  // Батлахаас өмнө давхар захиалга шалгах (#1)
  const empProfile = await db
    .select({
      workCondition:     employeeProfiles.workCondition,
      leaveExtraDays:    employeeProfiles.leaveExtraDays,
      isDisabledOrMinor: employeeProfiles.isDisabledOrMinor,
    })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, req.employeeId))
    .limit(1)
    .then(r => r[0]);

  if (empProfile) {
    const year         = new Date(req.startDate + "T00:00:00").getFullYear();
    const serviceYears = await calcServiceYears(req.employeeId);
    const entitlement  = calcLeaveEntitlement(
      serviceYears,
      (empProfile.workCondition ?? "normal") as WorkCondition,
      empProfile.isDisabledOrMinor ?? false,
      empProfile.leaveExtraDays ?? 0,
    );
    // Зөвхөн approved-ыг тооцно (энэ хүсэлт pending-ээс approved руу шилжих тул)
    const approvedRows = await db
      .select({ workDays: annualLeaveRequests.workDays })
      .from(annualLeaveRequests)
      .where(
        and(
          eq(annualLeaveRequests.employeeId, req.employeeId),
          eq(annualLeaveRequests.status, "approved"),
          gte(annualLeaveRequests.startDate, `${year}-01-01`),
          lte(annualLeaveRequests.startDate, `${year}-12-31`),
        )
      );
    const alreadyApproved = approvedRows.reduce((s, r) => s + r.workDays, 0);
    if (alreadyApproved + req.workDays > entitlement) {
      return { ok: false, error: `Ажилтны амралтын эрх хүрэлцэхгүй байна. Батлагдсан: ${alreadyApproved} өдөр, эрх: ${entitlement} өдөр.` };
    }
  }

  await db
    .update(annualLeaveRequests)
    .set({ status: "approved", reviewedBy: session.user.id, reviewedAt: new Date(), updatedAt: new Date() })
    .where(eq(annualLeaveRequests.id, id));

  const [profile] = await db
    .select({ userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, req.employeeId))
    .limit(1);

  if (profile?.userId) {
    void notify({
      organizationId: req.organizationId,
      userId:         profile.userId,
      actorId:        session.user.id,
      type:           "leave_approved",
      title:          "Ээлжийн амралт зөвшөөрөгдлөө",
      body:           (actor) => `${actor} таны ээлжийн амралтын хүсэлтийг зөвшөөрлөө.`,
      link:           "/leave",
    });
  }

  revalidatePath("/leave");
  revalidatePath("/leave/requests");
  return { ok: true, data: undefined };
}

export async function rejectLeaveRequest(input: unknown): Promise<ActionResult> {
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const parsed = rejectLeaveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { id, reviewNote } = parsed.data;

  const [req] = await db
    .select({
      id:             annualLeaveRequests.id,
      organizationId: annualLeaveRequests.organizationId,
      employeeId:     annualLeaveRequests.employeeId,
      status:         annualLeaveRequests.status,
    })
    .from(annualLeaveRequests)
    .where(eq(annualLeaveRequests.id, id))
    .limit(1);

  if (!req) return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (orgId && req.organizationId !== orgId) return { ok: false, error: "Эрх байхгүй." };
  if (req.status !== "pending") return { ok: false, error: "Зөвхөн хүлээгдэж буй хүсэлтийг татгалзах боломжтой." };

  await db
    .update(annualLeaveRequests)
    .set({ status: "rejected", reviewedBy: session.user.id, reviewedAt: new Date(), reviewNote, updatedAt: new Date() })
    .where(eq(annualLeaveRequests.id, id));

  const [profile] = await db
    .select({ userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, req.employeeId))
    .limit(1);

  if (profile?.userId) {
    void notify({
      organizationId: req.organizationId,
      userId:         profile.userId,
      actorId:        session.user.id,
      type:           "leave_rejected",
      title:          "Ээлжийн амралтын хүсэлт татгалзагдлаа",
      body:           (actor) => `${actor} таны ээлжийн амралтын хүсэлтийг татгалзлаа. Шалтгаан: ${reviewNote}`,
      link:           "/leave",
    });
  }

  revalidatePath("/leave");
  revalidatePath("/leave/requests");
  return { ok: true, data: undefined };
}
