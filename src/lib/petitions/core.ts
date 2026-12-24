/**
 * MP-19 petitions — cores shared by the server actions, pages, routes and DB tests. Not "use server".
 * Callers authenticate and check the module; every mutation re-checks the rules inside its transaction.
 * Citizen data leaves this file only through getPetitionCore (redacted by canSeePersonal).
 */
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, max, ne, or, type SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import { orgUnits, publicHolidays, userOrgUnits, users } from "@/db/schema";
import {
  petitionAttachments, petitionEvents, petitions, petitionSettings, petitionTopics, PETITION_KIND_LABELS,
  type PetitionChannel, type PetitionDayMode, type PetitionEventType, type PetitionFileStage, type PetitionKind, type PetitionStatus,
} from "@/db/schema/petitions";
import { addDays } from "@/lib/attendance/dates";
import { getUnitScopeIds } from "@/lib/rbac";
import { claimUploads } from "@/lib/storage/claim-uploads";
import { ubDateTimeOf, ubToday } from "@/lib/utils/tz";
import { usersWithPermission } from "@/server/queries/permission-holders";
import type { EditPetitionInput, PetitionSettingsInput, PetitionTopicInput, RegisterPetitionInput } from "@/lib/validators/petitions";
import { dueDateOf, dueSignal, OPEN_STATUSES, type DueSignal } from "./due-date";
import { canSeePersonal, canView, petitionActions, petitionNumber, redactPersonal, type PetitionActions, type PetitionFacts, type PetitionViewer } from "./rules";
import { reportTotals, type ReportTotals } from "./report";
import type { PetitionAccess } from "./scope";

export const PETITION_ERRORS = {
  notFound: "Өргөдөл олдсонгүй.",
  notAllowed: "Энэ үйлдлийг хийх боломжгүй. Өргөдлийн төлөв өөрчлөгдсөн эсвэл танд эрх байхгүй байна.",
  badFile: "Хавсралт файл буруу байна. Файлаа дахин хуулна уу.",
  badTopic: "Сэдэв олдсонгүй эсвэл идэвхгүй байна.",
  badPerson: "Сонгосон ажилтан идэвхгүй эсвэл энэ байгууллагад бүртгэлгүй байна.",
  badUnit: "Сонгосон нэгж олдсонгүй.",
  outOfScope: "Зөвхөн өөрийн нэгж, доод нэгжийн ажилтанд хуваарилна.",
  aboutAssignee: "Өргөдөлд дурдсан ажилтанд өөрт нь хариуцуулах боломжгүй.",
  sameAssignee: "Энэ нэгж, ажилтанд аль хэдийн хуваарилсан байна.",
  future: "Ирсэн огноо ирээдүйд байж болохгүй.",
  tooOld: "Нэг жилээс өмнө ирсэн өргөдөл бүртгэх боломжгүй.",
  dueRequired: "Хариу өгөх хугацааг сонгоно уу.",
  dueBeforeReceived: "Хугацаа ирсэн огнооноос өмнө байж болохгүй.",
  sameDue: "Шинэ хугацаа одоогийнхтой ижил байна.",
  topicExists: "Ийм нэртэй сэдэв бүртгэлтэй байна.",
} as const;

type Fail = { ok: false; error: string; field?: string };
const fail = (key: keyof typeof PETITION_ERRORS, field?: string): Fail => ({ ok: false, error: PETITION_ERRORS[key], field });
const fullName = (u: { lastName: string | null; firstName: string | null }) => [u.lastName, u.firstName].filter(Boolean).join(" ");
const stamp = (d: Date | null) => (d ? ubDateTimeOf(d).slice(0, 16) : null);
type Q = OrgTx | typeof db;
type Row = typeof petitions.$inferSelect;
export type PetitionSettings = { dueDays: number; dayMode: PetitionDayMode; warnDays: number };
export const DEFAULT_WARN_DAYS = 3;

const factsOf = (p: Row): PetitionFacts => ({ ...p, status: p.status as PetitionStatus });
const unitMembers = (unitIds: ReadonlySet<string>) =>
  db.select({ id: userOrgUnits.userId }).from(userOrgUnits).where(inArray(userOrgUnits.orgUnitId, [...unitIds]));

async function viewerOf(q: Q, p: Row, v: { userId: string; access: PetitionAccess }): Promise<PetitionViewer> {
  const { unitIds, manage, register } = v.access;
  let inScope = !!p.orgUnitId && unitIds.has(p.orgUnitId);
  if (!inScope && unitIds.size > 0 && p.assigneeId) inScope = await worksIn(q, p.assigneeId, unitIds);
  return { userId: v.userId, manage, register, inScope };
}

async function worksIn(q: Q, userId: string, unitIds: ReadonlySet<string>): Promise<boolean> {
  const [hit] = await q.select({ id: userOrgUnits.id }).from(userOrgUnits)
    .where(and(eq(userOrgUnits.userId, userId), inArray(userOrgUnits.orgUnitId, [...unitIds]))).limit(1);
  return !!hit;
}

// ── Settings ────────────────────────────────────────────────────────────────
export async function getPetitionSettings(orgId: string, q: Q = db): Promise<PetitionSettings | null> {
  const [s] = await q.select().from(petitionSettings).where(eq(petitionSettings.organizationId, orgId)).limit(1);
  return s ? { dueDays: s.dueDays, dayMode: s.dayMode as PetitionDayMode, warnDays: s.warnDays } : null;
}

export async function savePetitionSettingsCore(i: { orgId: string; userId: string; data: PetitionSettingsInput }): Promise<void> {
  const set = { ...i.data, updatedBy: i.userId, updatedAt: new Date() };
  await db.insert(petitionSettings).values({ organizationId: i.orgId, ...set })
    .onConflictDoUpdate({ target: petitionSettings.organizationId, set });
}

export type PetitionTopic = { id: string; name: string; isActive: boolean };
export async function listPetitionTopics(orgId: string, activeOnly = false): Promise<PetitionTopic[]> {
  return db.select({ id: petitionTopics.id, name: petitionTopics.name, isActive: petitionTopics.isActive }).from(petitionTopics)
    .where(and(eq(petitionTopics.organizationId, orgId), activeOnly ? eq(petitionTopics.isActive, true) : undefined)).orderBy(asc(petitionTopics.name));
}

export async function savePetitionTopicCore(i: { orgId: string; data: PetitionTopicInput }): Promise<{ ok: true; id: string } | Fail> {
  const { id, name, isActive } = i.data;
  return withOrg(i.orgId, async (tx): Promise<{ ok: true; id: string } | Fail> => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"petition-topic:" + i.orgId}))`);
    const [same] = await tx.select({ id: petitionTopics.id }).from(petitionTopics)
      .where(and(eq(petitionTopics.organizationId, i.orgId), sql`lower(${petitionTopics.name}) = lower(${name})`, id ? ne(petitionTopics.id, id) : undefined)).limit(1);
    if (same) return fail("topicExists", "name");
    const [row] = id
      ? await tx.update(petitionTopics).set({ name, isActive, updatedAt: new Date() })
        .where(and(eq(petitionTopics.id, id), eq(petitionTopics.organizationId, i.orgId))).returning({ id: petitionTopics.id })
      : await tx.insert(petitionTopics).values({ organizationId: i.orgId, name, isActive }).returning({ id: petitionTopics.id });
    return row ? { ok: true, id: row.id } : fail("badTopic");
  });
}

// ── Mutations ───────────────────────────────────────────────────────────────
type EventInput = { type: PetitionEventType; from?: string | null; to?: string | null; note?: string | null };
const addEvent = (tx: OrgTx, orgId: string, petitionId: string, actorId: string, e: EventInput) =>
  tx.insert(petitionEvents).values({ organizationId: orgId, petitionId, actorId, type: e.type, fromValue: e.from ?? null, toValue: e.to ?? null, note: e.note ?? null });

async function topicProblem(tx: OrgTx, orgId: string, topicId: string | undefined, current?: string | null): Promise<Fail | null> {
  if (!topicId || topicId === current) return null;
  const [t] = await tx.select({ id: petitionTopics.id }).from(petitionTopics)
    .where(and(eq(petitionTopics.id, topicId), eq(petitionTopics.organizationId, orgId), eq(petitionTopics.isActive, true))).limit(1);
  return t ? null : fail("badTopic", "topicId");
}

async function person(tx: OrgTx, orgId: string, userId: string): Promise<{ name: string } | null> {
  const [u] = await tx.select({ lastName: users.lastName, firstName: users.firstName }).from(users)
    .where(and(eq(users.id, userId), eq(users.organizationId, orgId), eq(users.isActive, true))).limit(1);
  return u ? { name: fullName(u) } : null;
}

async function saveFiles(tx: OrgTx, i: { orgId: string; userId: string; petitionId: string; stage: PetitionFileStage; files: readonly { fileUrl: string; fileName: string }[] }): Promise<Fail | null> {
  const claimed = await claimUploads(tx, { orgId: i.orgId, userId: i.userId, module: "petitions", entity: { type: "petition", id: i.petitionId }, files: i.files });
  if (!claimed) return fail("badFile", "attachments");
  if (claimed.length) await tx.insert(petitionAttachments).values(claimed.map((f) => ({ organizationId: i.orgId, petitionId: i.petitionId, stage: i.stage, ...f })));
  return null;
}

/** Undo the transaction but return a normal answer. */
class Refused extends Error { constructor(readonly fail: Fail) { super(fail.error); } }
const orUndo = <T,>(p: Promise<T>): Promise<T | Fail> => p.catch((e) => { if (e instanceof Refused) return e.fail; throw e; });

export async function registerPetitionCore(i: {
  orgId: string; userId: string; data: RegisterPetitionInput; now?: Date;
}): Promise<{ ok: true; id: string; number: string } | Fail> {
  const { orgId, userId, data: d } = i;
  const today = ubToday(i.now ?? new Date());
  if (d.receivedAt > today) return fail("future", "receivedAt");
  if (d.receivedAt < addDays(today, -365)) return fail("tooOld", "receivedAt");
  return orUndo(withOrg(orgId, async (tx): Promise<{ ok: true; id: string; number: string } | Fail> => {
    const settings = await getPetitionSettings(orgId, tx);
    let dueDate = d.dueDate;
    if (settings) {
      const holidays = settings.dayMode === "working"
        ? await tx.select({ d: publicHolidays.holidayDate }).from(publicHolidays).where(and(eq(publicHolidays.organizationId, orgId), gte(publicHolidays.holidayDate, d.receivedAt)))
        : [];
      dueDate = dueDateOf(d.receivedAt, settings.dueDays, settings.dayMode, new Set(holidays.map((h) => h.d)));
    }
    if (!dueDate) return fail("dueRequired", "dueDate");
    if (dueDate < d.receivedAt) return fail("dueBeforeReceived", "dueDate");
    const badTopic = await topicProblem(tx, orgId, d.topicId);
    if (badTopic) return badTopic;
    if (d.subjectUserId && !(await person(tx, orgId, d.subjectUserId))) return fail("badPerson", "subjectUserId");

    // One number at a time per organization and year
    const seqYear = Number(today.slice(0, 4));
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`petition-seq:${orgId}:${seqYear}`}))`);
    const [{ last }] = await tx.select({ last: max(petitions.seqNo) }).from(petitions)
      .where(and(eq(petitions.organizationId, orgId), eq(petitions.seqYear, seqYear)));
    const seqNo = (last ?? 0) + 1;
    const [row] = await tx.insert(petitions).values({
      organizationId: orgId, seqYear, seqNo, kind: d.kind, channel: d.channel, topicId: d.topicId ?? null, subject: d.subject, body: d.body,
      citizenName: d.citizenName ?? null, citizenPhone: d.citizenPhone ?? null, citizenAddress: d.citizenAddress ?? null,
      receivedAt: d.receivedAt, dueDate, originalDueDate: dueDate, subjectUserId: d.subjectUserId ?? null, registeredBy: userId,
    }).returning({ id: petitions.id });
    const badFile = await saveFiles(tx, { orgId, userId, petitionId: row.id, stage: "petition", files: d.attachments });
    if (badFile) throw new Refused(badFile);
    await addEvent(tx, orgId, row.id, userId, { type: "registered", to: dueDate });
    return { ok: true, id: row.id, number: petitionNumber({ seqYear, seqNo }) };
  }));
}

/** What a finished change tells the caller (for notifications and the audit log). Holds no citizen data. */
export type PetitionChange = {
  id: string; number: string; kindLabel: string; registeredBy: string; assigneeId: string | null; orgUnitId: string | null; subjectUserId: string | null;
};
type Actor = { orgId: string; userId: string; access: PetitionAccess; id: string; now?: Date };
type Patch = Partial<typeof petitions.$inferInsert>;

/** Lock the petition, check that `action` is open to this viewer now, then save the patch and its event. */
async function change(
  i: Actor, action: keyof PetitionActions,
  build: (tx: OrgTx, p: Row, now: Date) => Promise<{ patch: Patch; event: EventInput } | Fail>,
): Promise<{ ok: true; petition: PetitionChange } | Fail> {
  const now = i.now ?? new Date();
  return orUndo(withOrg(i.orgId, async (tx): Promise<{ ok: true; petition: PetitionChange } | Fail> => {
    const [p] = await tx.select().from(petitions).where(and(eq(petitions.id, i.id), eq(petitions.organizationId, i.orgId))).for("update").limit(1);
    if (!p) return fail("notFound");
    const viewer = await viewerOf(tx, p, i);
    if (!canView(factsOf(p), viewer)) return fail("notFound"); // a stranger gets the same answer as for a missing one
    if (!petitionActions(factsOf(p), viewer)[action]) return fail("notAllowed");
    const out = await build(tx, p, now);
    if ("ok" in out) throw new Refused(out);
    const [saved] = await tx.update(petitions).set({ ...out.patch, updatedAt: now }).where(eq(petitions.id, p.id)).returning();
    await addEvent(tx, i.orgId, p.id, i.userId, out.event);
    return {
      ok: true,
      petition: {
        id: p.id, number: petitionNumber(p), kindLabel: PETITION_KIND_LABELS[saved.kind as PetitionKind], registeredBy: p.registeredBy,
        assigneeId: saved.assigneeId, orgUnitId: saved.orgUnitId, subjectUserId: saved.subjectUserId,
      },
    };
  }));
}

const EDIT_LABELS = {
  kind: "төрөл", channel: "суваг", topicId: "сэдэв", subject: "гарчиг", body: "агуулга",
  citizenName: "иргэний нэр", citizenPhone: "иргэний утас", citizenAddress: "иргэний хаяг", subjectUserId: "дурдсан ажилтан",
} as const;

export const editPetitionCore = (i: Actor & { data: EditPetitionInput }) =>
  change(i, "edit", async (tx, p) => {
    const d = i.data;
    const badTopic = await topicProblem(tx, i.orgId, d.topicId, p.topicId);
    if (badTopic) return badTopic;
    if (d.subjectUserId && d.subjectUserId !== p.subjectUserId) {
      if (d.subjectUserId === p.assigneeId) return fail("aboutAssignee", "subjectUserId");
      if (!(await person(tx, i.orgId, d.subjectUserId))) return fail("badPerson", "subjectUserId");
    }
    const keys = Object.keys(EDIT_LABELS) as (keyof typeof EDIT_LABELS)[];
    const patch: Patch = Object.fromEntries(keys.map((k) => [k, d[k] ?? null]));
    // The history says which fields changed, never their (possibly personal) values
    const changed = keys.filter((k) => (d[k] ?? null) !== p[k]).map((k) => EDIT_LABELS[k]);
    return { patch, event: { type: "edited", note: changed.length ? `Засварласан: ${changed.join(", ")}` : "Өөрчлөлтгүй хадгалсан" } };
  });

async function targetLabel(tx: OrgTx, unitId: string | null, userId: string | null): Promise<string | null> {
  const [u] = unitId ? await tx.select({ name: orgUnits.name }).from(orgUnits).where(eq(orgUnits.id, unitId)).limit(1) : [];
  const [p] = userId ? await tx.select({ lastName: users.lastName, firstName: users.firstName }).from(users).where(eq(users.id, userId)).limit(1) : [];
  return [u?.name, p && fullName(p)].filter(Boolean).join(" · ") || null;
}

export const assignPetitionCore = (i: Actor & { orgUnitId?: string; assigneeId?: string; note?: string }) =>
  change(i, "assign", async (tx, p) => {
    const assigneeId = i.assigneeId ?? null;
    let orgUnitId = i.orgUnitId ?? null;
    if (assigneeId) {
      if (assigneeId === p.subjectUserId) return fail("aboutAssignee", "assigneeId");
      if (!(await person(tx, i.orgId, assigneeId))) return fail("badPerson", "assigneeId");
      if (!i.access.manage && !(await worksIn(tx, assigneeId, i.access.unitIds))) return fail("outOfScope", "assigneeId");
      if (!orgUnitId) {
        // The report groups by unit: a person alone brings their own unit
        const [own] = await tx.select({ id: userOrgUnits.orgUnitId }).from(userOrgUnits)
          .where(eq(userOrgUnits.userId, assigneeId)).orderBy(desc(userOrgUnits.isPrimary)).limit(1);
        orgUnitId = own?.id ?? p.orgUnitId;
      }
    }
    if (i.orgUnitId) {
      const [unit] = await tx.select({ id: orgUnits.id }).from(orgUnits)
        .where(and(eq(orgUnits.id, i.orgUnitId), eq(orgUnits.organizationId, i.orgId), eq(orgUnits.isActive, true))).limit(1);
      if (!unit) return fail("badUnit", "orgUnitId");
      if (!i.access.manage && !i.access.unitIds.has(i.orgUnitId)) return fail("outOfScope", "orgUnitId");
    }
    if (assigneeId === p.assigneeId && orgUnitId === p.orgUnitId) return fail("sameAssignee", "assigneeId");
    // Work already begun goes on when only the unit changes
    const status = p.status === "in_progress" && assigneeId === p.assigneeId ? "in_progress" : "assigned";
    return {
      patch: { orgUnitId, assigneeId, status },
      event: { type: "assigned", from: await targetLabel(tx, p.orgUnitId, p.assigneeId), to: await targetLabel(tx, orgUnitId, assigneeId), note: i.note },
    };
  });

export const startPetitionCore = (i: Actor) =>
  change(i, "start", async () => ({ patch: { status: "in_progress" }, event: { type: "started" } }));

export const changePetitionDueCore = (i: Actor & { dueDate: string; reason: string }) =>
  change(i, "changeDue", async (_tx, p) => {
    if (i.dueDate < p.receivedAt) return fail("dueBeforeReceived", "dueDate");
    if (i.dueDate === p.dueDate) return fail("sameDue", "dueDate");
    return { patch: { dueDate: i.dueDate }, event: { type: "due_changed", from: p.dueDate, to: i.dueDate, note: i.reason } };
  });

export const answerPetitionCore = (i: Actor & { answer: string; attachments: { fileUrl: string; fileName: string }[] }) =>
  change(i, "answer", async (tx, p, now) => {
    const bad = await saveFiles(tx, { orgId: i.orgId, userId: i.userId, petitionId: p.id, stage: "answer", files: i.attachments });
    if (bad) return bad;
    return { patch: { status: "answered", answerText: i.answer, answeredBy: i.userId, answeredAt: now }, event: { type: "answered", note: i.answer } };
  });

/** The earlier answer stays in the history and as the draft of the next one. */
export const reopenPetitionCore = (i: Actor & { reason: string }) =>
  change(i, "reopen", async () => ({ patch: { status: "in_progress", answeredBy: null, answeredAt: null }, event: { type: "reopened", note: i.reason } }));

export const closePetitionCore = (i: Actor) =>
  change(i, "close", async () => ({ patch: { status: "closed" }, event: { type: "closed" } }));

export const rejectPetitionCore = (i: Actor & { reason: string }) =>
  change(i, "reject", async () => ({ patch: { status: "rejected", rejectReason: i.reason }, event: { type: "rejected", note: i.reason } }));

// ── Who hears about it ──────────────────────────────────────────────────────
/** petition:manage holders, without the person the petition is about. */
export async function petitionManagers(orgId: string, subjectUserId: string | null): Promise<string[]> {
  return (await usersWithPermission(orgId, "petition:manage")).filter((u) => u !== subjectUserId);
}

export async function petitionUnitManagers(orgId: string, unitId: string, subjectUserId: string | null): Promise<string[]> {
  const out: string[] = [];
  for (const u of await usersWithPermission(orgId, "petition:manage:unit")) {
    if (u !== subjectUserId && (await getUnitScopeIds(u, orgId)).includes(unitId)) out.push(u);
  }
  return out;
}

// ── Reading ─────────────────────────────────────────────────────────────────
/** SQL twin of unitManages(); null = everything in the organization, undefined = nothing. */
function managedWhere(v: { userId: string; access: PetitionAccess }): SQL | null | undefined {
  if (v.access.manage) return null;
  if (v.access.unitIds.size === 0) return undefined;
  return and(
    or(inArray(petitions.orgUnitId, [...v.access.unitIds]), inArray(petitions.assigneeId, unitMembers(v.access.unitIds))),
    or(isNull(petitions.subjectUserId), ne(petitions.subjectUserId, v.userId)),
  )!;
}

export type PetitionListRow = {
  id: string; number: string; kind: PetitionKind; subject: string; topic: string | null; unit: string | null; assignee: string | null;
  receivedAt: string; dueDate: string; status: PetitionStatus; signal: DueSignal;
};
export type PetitionView = "mine" | "registered" | "open" | "overdue" | "all";
export const PETITION_LIST_LIMIT = 1000;

/** Lists never carry citizen data. `all` is one registration year; the others are not cut by year. */
export async function listPetitionsCore(v: {
  orgId: string; userId: string; access: PetitionAccess; view: PetitionView; year?: number; now?: Date;
}): Promise<PetitionListRow[]> {
  const today = ubToday(v.now ?? new Date());
  const conds: (SQL | undefined)[] = [eq(petitions.organizationId, v.orgId)];
  if (v.view === "mine") conds.push(eq(petitions.assigneeId, v.userId));
  else if (v.view === "registered") {
    if (!v.access.register) return [];
    conds.push(eq(petitions.registeredBy, v.userId));
  } else {
    const managed = managedWhere(v);
    if (managed === undefined) return [];
    if (managed) conds.push(managed);
    if (v.view === "all") conds.push(eq(petitions.seqYear, v.year ?? Number(today.slice(0, 4))));
    else conds.push(inArray(petitions.status, [...OPEN_STATUSES]));
    if (v.view === "overdue") conds.push(lt(petitions.dueDate, today));
  }
  const byDue = v.view === "open" || v.view === "overdue";
  const [rows, settings] = await Promise.all([
    db.select({ p: petitions, topic: petitionTopics.name, unit: orgUnits.name, lastName: users.lastName, firstName: users.firstName }).from(petitions)
      .leftJoin(petitionTopics, eq(petitionTopics.id, petitions.topicId))
      .leftJoin(orgUnits, eq(orgUnits.id, petitions.orgUnitId))
      .leftJoin(users, eq(users.id, petitions.assigneeId))
      .where(and(...conds))
      .orderBy(...(byDue ? [asc(petitions.dueDate)] : []), desc(petitions.seqYear), desc(petitions.seqNo)).limit(PETITION_LIST_LIMIT),
    getPetitionSettings(v.orgId),
  ]);
  return rows.map(({ p, topic, unit, ...a }) => ({
    id: p.id, number: petitionNumber(p), kind: p.kind as PetitionKind, subject: p.subject, topic, unit, assignee: fullName(a) || null,
    receivedAt: p.receivedAt, dueDate: p.dueDate, status: p.status as PetitionStatus,
    signal: dueSignal(factsAndDue(p), today, settings?.warnDays ?? DEFAULT_WARN_DAYS),
  }));
}
const factsAndDue = (p: Row) => ({ status: p.status as PetitionStatus, dueDate: p.dueDate });

/** Dashboard notice: open petitions this person must answer. */
export async function countMyPetitions(v: { orgId: string; userId: string; now?: Date }): Promise<{ open: number; overdue: number }> {
  const today = ubToday(v.now ?? new Date());
  const rows = await db.select({ dueDate: petitions.dueDate }).from(petitions)
    .where(and(eq(petitions.organizationId, v.orgId), eq(petitions.assigneeId, v.userId), inArray(petitions.status, [...OPEN_STATUSES])));
  return { open: rows.length, overdue: rows.filter((r) => r.dueDate < today).length };
}

export type PetitionDetail = {
  id: string; number: string; kind: PetitionKind; channel: PetitionChannel; topicId: string | null; topic: string | null; subject: string; body: string;
  citizenName: string | null; citizenPhone: string | null; citizenAddress: string | null;
  /** false: the viewer may not see who wrote it (the three fields above are blank). */
  personalVisible: boolean;
  receivedAt: string; dueDate: string; originalDueDate: string; signal: DueSignal; status: PetitionStatus;
  orgUnitId: string | null; unit: string | null; assigneeId: string | null; assignee: string | null; subjectUserId: string | null; subjectUser: string | null;
  registeredBy: string; createdAt: string; answerText: string | null; answeredBy: string | null; answeredAt: string | null; rejectReason: string | null;
  attachments: { id: string; stage: PetitionFileStage; fileName: string }[];
  events: { id: string; type: PetitionEventType; actor: string | null; from: string | null; to: string | null; note: string | null; at: string }[];
  actions: PetitionActions;
};

type Viewer = { orgId: string; userId: string; access: PetitionAccess; now?: Date };

export async function getPetitionCore(v: Viewer, id: string): Promise<PetitionDetail | null> {
  const [raw] = await db.select().from(petitions).where(and(eq(petitions.id, id), eq(petitions.organizationId, v.orgId))).limit(1);
  if (!raw) return null;
  const viewer = await viewerOf(db, raw, v);
  const facts = factsOf(raw);
  if (!canView(facts, viewer)) return null;
  const personalVisible = canSeePersonal(facts, viewer);
  const p = redactPersonal(raw, personalVisible);
  const [events, files, [topic], [unit], settings] = await Promise.all([
    db.select().from(petitionEvents).where(eq(petitionEvents.petitionId, id)).orderBy(desc(petitionEvents.createdAt)),
    personalVisible
      ? db.select({ id: petitionAttachments.id, stage: petitionAttachments.stage, fileName: petitionAttachments.fileName }).from(petitionAttachments)
        .where(eq(petitionAttachments.petitionId, id)).orderBy(asc(petitionAttachments.createdAt))
      : Promise.resolve([]),
    p.topicId ? db.select({ name: petitionTopics.name }).from(petitionTopics).where(eq(petitionTopics.id, p.topicId)) : Promise.resolve([]),
    p.orgUnitId ? db.select({ name: orgUnits.name }).from(orgUnits).where(eq(orgUnits.id, p.orgUnitId)) : Promise.resolve([]),
    getPetitionSettings(v.orgId),
  ]);
  const ids = [...new Set([p.assigneeId, p.subjectUserId, p.registeredBy, p.answeredBy, ...events.map((e) => e.actorId)].filter((x): x is string => !!x))];
  const names = new Map((await db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName }).from(users).where(inArray(users.id, ids)))
    .map((u) => [u.id, fullName(u)]));
  const nameOf = (u: string | null) => (u ? names.get(u) ?? null : null);
  return {
    id, number: petitionNumber(p), kind: p.kind as PetitionKind, channel: p.channel as PetitionChannel, topicId: p.topicId, topic: topic?.name ?? null,
    subject: p.subject, body: p.body, citizenName: p.citizenName, citizenPhone: p.citizenPhone, citizenAddress: p.citizenAddress, personalVisible,
    receivedAt: p.receivedAt, dueDate: p.dueDate, originalDueDate: p.originalDueDate, status: facts.status,
    signal: dueSignal(factsAndDue(p), ubToday(v.now ?? new Date()), settings?.warnDays ?? DEFAULT_WARN_DAYS),
    orgUnitId: p.orgUnitId, unit: unit?.name ?? null, assigneeId: p.assigneeId, assignee: nameOf(p.assigneeId),
    subjectUserId: p.subjectUserId, subjectUser: nameOf(p.subjectUserId), registeredBy: nameOf(p.registeredBy) ?? "", createdAt: stamp(p.createdAt)!,
    answerText: p.answerText, answeredBy: nameOf(p.answeredBy), answeredAt: stamp(p.answeredAt), rejectReason: p.rejectReason,
    attachments: files.map((f) => ({ ...f, stage: f.stage as PetitionFileStage })),
    events: events.map((e) => ({ id: e.id, type: e.type as PetitionEventType, actor: nameOf(e.actorId), from: e.fromValue, to: e.toValue, note: e.note, at: stamp(e.createdAt)! })),
    actions: petitionActions(facts, viewer),
  };
}

/** A scan, only for those who may see the citizen's data. */
export async function getPetitionFile(v: Viewer, attachmentId: string): Promise<{ fileUrl: string; fileName: string } | null> {
  const [f] = await db.select({ p: petitions, fileUrl: petitionAttachments.fileUrl, fileName: petitionAttachments.fileName }).from(petitionAttachments)
    .innerJoin(petitions, eq(petitions.id, petitionAttachments.petitionId))
    .where(and(eq(petitionAttachments.id, attachmentId), eq(petitionAttachments.organizationId, v.orgId))).limit(1);
  if (!f || !canSeePersonal(factsOf(f.p), await viewerOf(db, f.p, v))) return null;
  return { fileUrl: f.fileUrl, fileName: f.fileName };
}

/** People and units this viewer can hand a petition to. */
export async function assignOptions(orgId: string, access: PetitionAccess) {
  const [people, units] = await Promise.all([
    db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName }).from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true), access.manage ? undefined : inArray(users.id, unitMembers(access.unitIds))))
      .orderBy(asc(users.lastName), asc(users.firstName)),
    db.select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits)
      .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true), access.manage ? undefined : inArray(orgUnits.id, [...access.unitIds])))
      .orderBy(asc(orgUnits.name)),
  ]);
  return { people: people.map((p) => ({ id: p.id, name: fullName(p) })), units };
}

// ── Report ──────────────────────────────────────────────────────────────────
export type PetitionReport = {
  totals: ReportTotals;
  groups: { title: string; rows: (ReportTotals & { label: string })[] }[];
  items: (Omit<PetitionListRow, "id" | "subject" | "signal"> & { answeredAt: string | null })[];
};

/** Petitions received from..to that this viewer manages. Without subject, text and citizen data. null: no right. */
export async function getPetitionReport(v: Viewer & { from: string; to: string }): Promise<PetitionReport | null> {
  const managed = managedWhere(v);
  if (managed === undefined) return null;
  const today = ubToday(v.now ?? new Date());
  const rows = await db.select({
    seqYear: petitions.seqYear, seqNo: petitions.seqNo, kind: petitions.kind, status: petitions.status, receivedAt: petitions.receivedAt,
    dueDate: petitions.dueDate, answeredAt: petitions.answeredAt, topic: petitionTopics.name, unit: orgUnits.name, lastName: users.lastName, firstName: users.firstName,
  }).from(petitions)
    .leftJoin(petitionTopics, eq(petitionTopics.id, petitions.topicId))
    .leftJoin(orgUnits, eq(orgUnits.id, petitions.orgUnitId))
    .leftJoin(users, eq(users.id, petitions.assigneeId))
    .where(and(eq(petitions.organizationId, v.orgId), gte(petitions.receivedAt, v.from), lte(petitions.receivedAt, v.to), managed ?? undefined))
    .orderBy(asc(petitions.receivedAt), asc(petitions.seqYear), asc(petitions.seqNo));
  const all = rows.map((r) => ({ ...r, status: r.status as PetitionStatus }));
  const group = (title: string, label: (r: (typeof all)[number]) => string) => ({
    title,
    rows: [...Map.groupBy(all, label)].map(([l, rs]) => ({ label: l, ...reportTotals(rs, today) })).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label)),
  });
  return {
    totals: reportTotals(all, today),
    groups: [
      group("Төрлөөр", (r) => PETITION_KIND_LABELS[r.kind as PetitionKind]),
      group("Сэдвээр", (r) => r.topic ?? "Сэдэвгүй"),
      group("Нэгжээр", (r) => r.unit ?? "Хуваарилаагүй"),
    ],
    items: all.map((r) => ({
      number: petitionNumber(r), kind: r.kind as PetitionKind, topic: r.topic, unit: r.unit, assignee: fullName(r) || null,
      receivedAt: r.receivedAt, dueDate: r.dueDate, status: r.status, answeredAt: stamp(r.answeredAt),
    })),
  };
}

/** Years with petitions (by registration or receipt), newest first; always includes this year. */
export async function petitionYears(orgId: string, now = new Date()): Promise<number[]> {
  const current = Number(ubToday(now).slice(0, 4));
  const [r] = await db.select({ first: sql<string | null>`min(${petitions.receivedAt})` }).from(petitions).where(eq(petitions.organizationId, orgId));
  const from = r?.first ? Math.min(Number(r.first.slice(0, 4)), current) : current;
  return Array.from({ length: current - from + 1 }, (_, i) => current - i);
}
