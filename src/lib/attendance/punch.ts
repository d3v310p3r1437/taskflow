/**
 * Writing a punch (MP-01). Not "use server": shared by the web action here and the QR action (Task 4).
 * The 60-second duplicate guard runs under a per-user advisory lock, so two simultaneous clicks cannot
 * both pass the check.
 */
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { attendancePunches } from "@/db/schema/attendance";
import { users } from "@/db/schema";
import { getAttendanceSettings } from "./load";
import { verifyQrToken } from "./qr-token";

export const DUPLICATE_WINDOW_MS = 60_000;

export const PUNCH_ERRORS = {
  qrOnly: "Зөвхөн QR кодоор бүртгэнэ.",
  webOff: "Вэб бүртгэл идэвхгүй байна.",
  qrOff: "QR бүртгэл идэвхгүй байна.",
  qrExpired: "QR кодын хугацаа дууссан, дахин уншуулна уу.",
  qrWrongOrg: "Энэ QR код таны байгууллагынх биш байна.",
  inactive: "Идэвхгүй хэрэглэгч бүртгүүлэх боломжгүй.",
  duplicate: "Саяхан бүртгүүлсэн байна. Нэг минутын дараа дахин оролдоно уу.",
} as const;

export type PunchOutcome = { ok: true; at: Date } | { ok: false; error: string };

/** Inserts a web/QR punch unless the same user punched within the last 60 seconds. */
export async function insertPunch(input: {
  orgId: string;
  userId: string;
  source: "web" | "qr";
  direction: "in" | "out" | "auto";
  ip?: string | null;
  now?: Date;
}): Promise<PunchOutcome> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"attendance:" + input.userId}))`);
    const [recent] = await tx.select({ id: attendancePunches.id }).from(attendancePunches)
      .where(and(
        eq(attendancePunches.userId, input.userId),
        inArray(attendancePunches.source, ["web", "qr"]),
        gte(attendancePunches.punchedAt, new Date(now.getTime() - DUPLICATE_WINDOW_MS)),
      )).limit(1);
    if (recent) return { ok: false as const, error: PUNCH_ERRORS.duplicate };
    await tx.insert(attendancePunches).values({
      organizationId: input.orgId,
      userId: input.userId,
      punchedAt: now,
      direction: input.direction,
      source: input.source,
      ip: input.ip ? input.ip.slice(0, 64) : null,
      createdBy: input.userId,
    });
    return { ok: true as const, at: now };
  });
}

/** Web check-in rules: method enabled, not QR-only, then insert. */
export async function punchWebCore(input: {
  orgId: string;
  userId: string;
  direction: "in" | "out";
  ip?: string | null;
  now?: Date;
}): Promise<PunchOutcome> {
  const settings = await getAttendanceSettings(input.orgId);
  if (settings.qrOnly) return { ok: false, error: PUNCH_ERRORS.qrOnly };
  if (!settings.methods.web) return { ok: false, error: PUNCH_ERRORS.webOff };
  return insertPunch({ ...input, source: "web" });
}

/**
 * QR check-in rules: the scanned org must be the user's own org, QR method enabled, user active,
 * token valid (current or previous 30 s window), then insert with the 60 s duplicate guard.
 */
export async function punchQrCore(input: {
  orgId: string; // the session's organization
  claimedOrgId: string; // `o` from the scanned URL
  userId: string;
  token: string;
  ip?: string | null;
  now?: Date;
}): Promise<PunchOutcome> {
  if (input.claimedOrgId !== input.orgId) return { ok: false, error: PUNCH_ERRORS.qrWrongOrg };
  const now = input.now ?? new Date();
  const settings = await getAttendanceSettings(input.orgId);
  if (!settings.methods.qr) return { ok: false, error: PUNCH_ERRORS.qrOff };
  const [u] = await db.select({ active: users.isActive }).from(users)
    .where(and(eq(users.id, input.userId), eq(users.organizationId, input.orgId))).limit(1);
  if (!u?.active) return { ok: false, error: PUNCH_ERRORS.inactive };
  if (!verifyQrToken(settings.qrSecret, input.orgId, input.token, now)) return { ok: false, error: PUNCH_ERRORS.qrExpired };
  return insertPunch({ orgId: input.orgId, userId: input.userId, source: "qr", direction: "auto", ip: input.ip, now });
}
