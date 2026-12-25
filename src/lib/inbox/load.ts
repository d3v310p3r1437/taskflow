/**
 * «Танаас хүлээж буй»: what waits for this person across the modules, as counts with a link.
 * Not "use server". Each source runs only when its module is on, and one failing source never hides
 * the others. Who may decide what is the modules' own rule (scope helpers), never repeated here.
 */
import { and, count, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { tasks } from "@/db/schema/tasks";
import { annualLeaveRequests } from "@/db/schema/annual-leave";
import { listCorrectionsCore } from "@/lib/attendance/corrections";
import { isAttendanceManager, type AttendanceScope } from "@/lib/attendance/scope";
import type { ModuleKey } from "@/lib/modules/registry";
import { countMyPetitions } from "@/lib/petitions/core";
import { countMyPending } from "@/lib/policies/core";
import { listMySafetyTasks } from "@/lib/safety/core";
import { countMyDraftInspections } from "@/lib/safety/inspections";
import { listTripsCore } from "@/lib/trips/core";
import type { TripScope } from "@/lib/trips/rules";
import { isTripManager } from "@/lib/trips/scope";
import { logActionError } from "@/server/actions/types";

export type InboxKey = "tasks" | "policies" | "petitions" | "safety" | "inspections" | "taskReview" | "leave" | "trips" | "corrections";
export type InboxItem = { key: InboxKey; label: string; href: string; count: number; overdue: number };
export type InboxViewer = {
  orgId: string; userId: string; now?: Date;
  modules: ReadonlySet<ModuleKey>;
  /** hr:write — decides annual leave requests. */
  decidesLeave: boolean;
  trips: TripScope; attendance: AttendanceScope;
};

type Counts = { count: number; overdue: number };
type Source = { key: InboxKey; module: ModuleKey; label: string; href: string; when?: boolean; load: () => Promise<Counts> };
const plain = (n: number): Counts => ({ count: n, overdue: 0 });

export async function loadInbox(v: InboxViewer): Promise<InboxItem[]> {
  const { orgId, userId } = v, now = v.now ?? new Date();
  const me = { orgId, userId, now };
  const sources: Source[] = [
    { key: "tasks", module: "tasks", label: "Хийх даалгавар", href: "/tasks", load: async () => {
      const [r] = await db.select({ count: count(), overdue: sql<number>`count(*) filter (where ${lt(tasks.dueDate, now)})`.mapWith(Number) }).from(tasks)
        .where(and(eq(tasks.organizationId, orgId), eq(tasks.assignedTo, userId), inArray(tasks.status, ["new", "in_progress", "returned"])));
      return r;
    } },
    { key: "safety", module: "safety", label: "Хийх залруулах арга хэмжээ (ХАБЭА)", href: "/safety?tab=tasks", load: async () => {
      const rows = await listMySafetyTasks(me);
      return { count: rows.length, overdue: rows.filter((r) => r.overdue).length };
    } },
    { key: "inspections", module: "safety", label: "Дуусгаагүй ХАБЭА-н үзлэг", href: "/safety/inspections", load: async () => plain(await countMyDraftInspections(me)) },
    { key: "petitions", module: "petitions", label: "Хариу өгөх өргөдөл", href: "/petitions", load: async () => {
      const r = await countMyPetitions(me);
      return { count: r.open, overdue: r.overdue };
    } },
    { key: "policies", module: "policies", label: "Танилцах журам", href: "/policies", load: async () => {
      const r = await countMyPending(me);
      return { count: r.pending, overdue: r.overdue };
    } },
    { key: "taskReview", module: "tasks", label: "Шалгах даалгавар", href: "/tasks?tab=assigned", load: async () => {
      const [r] = await db.select({ n: count() }).from(tasks)
        .where(and(eq(tasks.organizationId, orgId), eq(tasks.assignedBy, userId), eq(tasks.status, "submitted")));
      return plain(r.n);
    } },
    { key: "leave", module: "leave", label: "Шийдвэрлэх амралтын хүсэлт", href: "/leave?tab=requests", when: v.decidesLeave, load: async () => {
      const [r] = await withOrg(orgId, (tx) => tx.select({ n: count() }).from(annualLeaveRequests)
        .where(and(eq(annualLeaveRequests.organizationId, orgId), eq(annualLeaveRequests.status, "pending"))));
      return plain(r.n);
    } },
    { key: "trips", module: "trips", label: "Шийдвэрлэх томилолт", href: "/trips?tab=review", when: isTripManager(v.trips), load: async () =>
      plain((await listTripsCore({ ...me, view: "scope", scope: v.trips, status: "pending" })).filter((t) => t.canReview).length) },
    { key: "corrections", module: "attendance", label: "Шийдвэрлэх ирцийн засвар", href: "/attendance/corrections", when: isAttendanceManager(v.attendance), load: async () =>
      // nobody decides their own correction
      plain((await listCorrectionsCore({ orgId, scope: v.attendance, status: "pending" })).filter((c) => c.userId !== userId).length) },
  ];
  const loaded = await Promise.all(sources.filter((s) => s.when !== false && v.modules.has(s.module)).map(async ({ key, label, href, load }) => {
    try {
      return { key, label, href, ...(await load()) };
    } catch (err) {
      logActionError(`inbox.${key}`, err);
      return null;
    }
  }));
  return loaded.filter((i): i is InboxItem => i !== null && i.count > 0);
}
