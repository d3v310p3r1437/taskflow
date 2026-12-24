/** MP-18 policy acknowledgement rules — pure, client-safe. Dates are UB calendar days ("yyyy-MM-dd"). */
import { addDays } from "@/lib/attendance/dates";

export type VersionFact = {
  id: string; versionNo: number; requiresAck: boolean; effectiveDate: string;
  /** UB day of publishing; null = still a draft. */
  publishedOn: string | null;
};
export type AckStatus = "acked" | "pending" | "overdue" | "on_leave" | "not_required";
export const ACK_STATUS_LABELS: Record<AckStatus, string> = {
  acked:        "Танилцсан",
  pending:      "Хүлээгдэж буй",
  overdue:      "Хугацаа хэтэрсэн",
  on_leave:     "Чөлөөтэй",
  not_required: "Шаардлагагүй",
};

const latest = (vs: readonly VersionFact[]) => vs.reduce<VersionFact | null>((a, v) => (!a || v.versionNo > a.versionNo ? v : a), null);
const inForce = (vs: readonly VersionFact[], today: string) => vs.filter((v) => v.publishedOn !== null && v.effectiveDate <= today);

/** The text everybody follows today. */
export const currentVersion = (vs: readonly VersionFact[], today: string) => latest(inForce(vs, today));
/** Published, but in force only later (and not already overtaken by a newer version). */
export function upcomingVersion(vs: readonly VersionFact[], today: string): VersionFact | null {
  const next = latest(vs.filter((v) => v.publishedOn !== null && v.effectiveDate > today));
  return next && next.versionNo > (currentVersion(vs, today)?.versionNo ?? 0) ? next : null;
}
/** The newest version in force that has to be acknowledged; this one or any newer one counts. */
export const requiredVersion = (vs: readonly VersionFact[], today: string) => latest(inForce(vs, today).filter((v) => v.requiresAck));

export type AckInput = {
  versions: readonly VersionFact[];
  ackedVersionIds: ReadonlySet<string>;
  /** Day the policy started to apply to this person (account, unit or target added). */
  since: string;
  ackDays: number;
  onLeave: boolean;
  today: string;
};
export type AckResult = { status: AckStatus; dueDate: string | null };

export function ackState(i: AckInput): AckResult {
  const need = requiredVersion(i.versions, i.today);
  if (!need) return { status: "not_required", dueDate: null };
  if (i.versions.some((v) => i.ackedVersionIds.has(v.id) && v.versionNo >= need.versionNo)) return { status: "acked", dueDate: null };
  const from = [need.effectiveDate, need.publishedOn!, i.since].sort().at(-1)!;
  const dueDate = addDays(from, i.ackDays);
  if (i.onLeave) return { status: "on_leave", dueDate };
  return { status: dueDate < i.today ? "overdue" : "pending", dueDate };
}

/** Does this person still have to acknowledge? (also while on leave) */
export const needsAck = (s: AckStatus) => s === "pending" || s === "overdue" || s === "on_leave";
