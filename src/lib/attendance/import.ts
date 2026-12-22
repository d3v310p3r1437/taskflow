/**
 * MP-01 file import cores: inspect → preview (no writes) → commit. The commit re-parses the file;
 * nothing from the preview is trusted. Not "use server" — see server/actions/attendance-import.ts.
 * Re-importing the same file is idempotent: UNIQUE(user_id, punched_at, source) + onConflictDoNothing.
 */
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { attendanceDeviceUsers, attendanceImportBatches, attendancePunches } from "@/db/schema/attendance";
import { ubDateTimeOf } from "@/lib/utils/tz";
import {
  guessMapping, isValidMapping, parseAttendanceRows, readImportGrid,
  type ImportMapping, type ParseError, type ParsedRow,
} from "./import-parse";

const SAMPLE_ROWS = 6;
const LIST_CAP = 50;
const CHUNK = 1000;

export type InspectResult = {
  columnCount: number;
  sample: string[][];
  totalRows: number;
  mapping: ImportMapping | null;
  mappingFrom: "last" | "guess" | null;
};

async function lastMapping(orgId: string): Promise<ImportMapping | null> {
  const [b] = await db.select({ mapping: attendanceImportBatches.mapping }).from(attendanceImportBatches)
    .where(eq(attendanceImportBatches.organizationId, orgId))
    .orderBy(desc(attendanceImportBatches.createdAt)).limit(1);
  const m = b?.mapping as ImportMapping | null | undefined;
  return m && typeof m === "object" && isValidMapping(m) ? m : null;
}

export async function inspectImportCore(
  orgId: string, buf: Buffer, fileName: string,
): Promise<{ ok: true; data: InspectResult } | { ok: false; error: string }> {
  const g = await readImportGrid(buf, fileName);
  if (!g.ok) return g;
  const columnCount = g.grid.reduce((n, r) => Math.max(n, r.length), 0);
  if (columnCount === 0) return { ok: false, error: "Файлд мөр олдсонгүй." };
  const sample = g.grid.slice(0, SAMPLE_ROWS).map((r) => Array.from({ length: columnCount }, (_, i) => String(r[i] ?? "")));

  let mapping: ImportMapping | null = null;
  let mappingFrom: InspectResult["mappingFrom"] = null;
  const last = await lastMapping(orgId);
  const fits = (m: ImportMapping) =>
    [m.deviceIdCol, m.dateTimeCol, m.dateCol, m.timeCol].every((c) => c === undefined || c < columnCount);
  if (last && fits(last)) { mapping = last; mappingFrom = "last"; }
  else {
    const guess = guessMapping(sample[0] ?? []);
    if (guess) { mapping = guess; mappingFrom = "guess"; }
  }
  return { ok: true, data: { columnCount, sample, totalRows: g.grid.length, mapping, mappingFrom } };
}

type Resolved = {
  matched: { userId: string; deviceUserId: string; at: Date }[];
  unmatchedDeviceIds: string[];
  inactive: { deviceUserId: string; name: string }[];
  inactiveRows: number;
  unmatchedRows: number;
  fileDuplicates: number;
};

async function resolveRows(orgId: string, rows: ParsedRow[]): Promise<Resolved> {
  const ids = [...new Set(rows.map((r) => r.deviceUserId))];
  const map = new Map<string, { userId: string; active: boolean; name: string }>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = await db.select({
      deviceUserId: attendanceDeviceUsers.deviceUserId, userId: users.id, active: users.isActive,
      lastName: users.lastName, firstName: users.firstName,
    }).from(attendanceDeviceUsers)
      .innerJoin(users, eq(users.id, attendanceDeviceUsers.userId))
      .where(and(eq(attendanceDeviceUsers.organizationId, orgId), inArray(attendanceDeviceUsers.deviceUserId, ids.slice(i, i + CHUNK))));
    for (const p of part) map.set(p.deviceUserId, { userId: p.userId, active: p.active, name: `${p.lastName} ${p.firstName}`.trim() });
  }
  const out: Resolved = { matched: [], unmatchedDeviceIds: [], inactive: [], inactiveRows: 0, unmatchedRows: 0, fileDuplicates: 0 };
  const unmatched = new Set<string>();
  const inactive = new Map<string, string>();
  const seen = new Set<string>();
  for (const r of rows) {
    const u = map.get(r.deviceUserId);
    if (!u) { unmatched.add(r.deviceUserId); out.unmatchedRows++; continue; }
    if (!u.active) { inactive.set(r.deviceUserId, u.name); out.inactiveRows++; continue; }
    const key = `${u.userId}|${r.at.getTime()}`;
    if (seen.has(key)) { out.fileDuplicates++; continue; }
    seen.add(key);
    out.matched.push({ userId: u.userId, deviceUserId: r.deviceUserId, at: r.at });
  }
  out.unmatchedDeviceIds = [...unmatched];
  out.inactive = [...inactive].map(([deviceUserId, name]) => ({ deviceUserId, name }));
  return out;
}

export type ImportPreview = {
  totalRows: number;
  parsedRows: number;
  errors: ParseError[];
  errorCount: number;
  matched: number;
  matchedUsers: number;
  unmatchedDeviceIds: string[];
  unmatchedCount: number;
  inactive: { deviceUserId: string; name: string }[];
  duplicates: number;
  fresh: number;
  range: { from: string; to: string } | null;
  sample: { deviceUserId: string; at: string }[];
};

type Loaded = { ok: true; parsed: ReturnType<typeof parseAttendanceRows>; resolved: Resolved } | { ok: false; error: string };

async function load(orgId: string, buf: Buffer, fileName: string, mapping: ImportMapping): Promise<Loaded> {
  if (!isValidMapping(mapping)) return { ok: false, error: "Багана тааруулалт дутуу байна: ажилтны ID болон огноо/цаг баганыг заана уу." };
  const g = await readImportGrid(buf, fileName);
  if (!g.ok) return g;
  const parsed = parseAttendanceRows(g.grid, mapping);
  if (parsed.totalRows === 0) return { ok: false, error: "Файлд мөр олдсонгүй." };
  return { ok: true, parsed, resolved: await resolveRows(orgId, parsed.rows) };
}

export async function previewImportCore(
  orgId: string, buf: Buffer, fileName: string, mapping: ImportMapping,
): Promise<{ ok: true; data: ImportPreview } | { ok: false; error: string }> {
  const l = await load(orgId, buf, fileName, mapping);
  if (!l.ok) return l;
  const { parsed, resolved } = l;
  let existing = 0;
  if (resolved.matched.length > 0) {
    const times = resolved.matched.map((m) => m.at.getTime());
    const userIds = [...new Set(resolved.matched.map((m) => m.userId))];
    const have = new Set<string>();
    for (let i = 0; i < userIds.length; i += CHUNK) {
      const rows = await db.select({ userId: attendancePunches.userId, at: attendancePunches.punchedAt }).from(attendancePunches)
        .where(and(
          eq(attendancePunches.organizationId, orgId), eq(attendancePunches.source, "import"),
          inArray(attendancePunches.userId, userIds.slice(i, i + CHUNK)),
          gte(attendancePunches.punchedAt, new Date(Math.min(...times))), lte(attendancePunches.punchedAt, new Date(Math.max(...times))),
        ));
      for (const r of rows) have.add(`${r.userId}|${r.at.getTime()}`);
    }
    existing = resolved.matched.filter((m) => have.has(`${m.userId}|${m.at.getTime()}`)).length;
  }
  const duplicates = existing + resolved.fileDuplicates;
  const times = parsed.rows.map((r) => r.at.getTime());
  return {
    ok: true,
    data: {
      totalRows: parsed.totalRows,
      parsedRows: parsed.rows.length,
      errors: parsed.errors.slice(0, LIST_CAP),
      errorCount: parsed.errors.length,
      matched: resolved.matched.length,
      matchedUsers: new Set(resolved.matched.map((m) => m.userId)).size,
      unmatchedDeviceIds: resolved.unmatchedDeviceIds.slice(0, LIST_CAP),
      unmatchedCount: resolved.unmatchedDeviceIds.length,
      inactive: resolved.inactive.slice(0, LIST_CAP),
      duplicates,
      fresh: Math.max(0, resolved.matched.length - existing),
      range: times.length ? { from: ubDateTimeOf(new Date(Math.min(...times))), to: ubDateTimeOf(new Date(Math.max(...times))) } : null,
      sample: parsed.rows.slice(0, 5).map((r) => ({ deviceUserId: r.deviceUserId, at: ubDateTimeOf(r.at) })),
    },
  };
}

export type CommitResult = {
  batchId: string;
  rowCount: number;
  inserted: number;
  skipped: number;
  unmatchedDeviceIds: string[];
  errorCount: number;
};

export async function commitImportCore(input: {
  orgId: string; userId: string; buf: Buffer; fileName: string; mapping: ImportMapping;
}): Promise<{ ok: true; data: CommitResult } | { ok: false; error: string }> {
  const l = await load(input.orgId, input.buf, input.fileName, input.mapping);
  if (!l.ok) return l;
  const { parsed, resolved } = l;
  const rowCount = parsed.totalRows;

  const data = await db.transaction(async (tx) => {
    const [batch] = await tx.insert(attendanceImportBatches).values({
      organizationId: input.orgId,
      fileName: input.fileName.slice(0, 255),
      rowCount,
      mapping: input.mapping,
      uploadedBy: input.userId,
    }).returning({ id: attendanceImportBatches.id });

    let inserted = 0;
    for (let i = 0; i < resolved.matched.length; i += CHUNK) {
      const res = await tx.insert(attendancePunches).values(
        resolved.matched.slice(i, i + CHUNK).map((m) => ({
          organizationId: input.orgId,
          userId: m.userId,
          punchedAt: m.at,
          direction: "auto" as const,
          source: "import" as const,
          deviceUserId: m.deviceUserId,
          importBatchId: batch.id,
          createdBy: input.userId,
        })),
      ).onConflictDoNothing().returning({ id: attendancePunches.id });
      inserted += res.length;
    }
    const skipped = rowCount - inserted;
    await tx.update(attendanceImportBatches)
      .set({ insertedCount: inserted, skippedCount: skipped })
      .where(eq(attendanceImportBatches.id, batch.id));
    return { batchId: batch.id, rowCount, inserted, skipped };
  });
  return {
    ok: true,
    data: { ...data, unmatchedDeviceIds: resolved.unmatchedDeviceIds.slice(0, LIST_CAP), errorCount: parsed.errors.length },
  };
}
