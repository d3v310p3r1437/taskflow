/**
 * Даалгаврын төлөв шилжилт, эрх, хугацааны цэвэр дүрмүүд (DB/session-гүй).
 * Бүх шалгалт алдааны мессеж (string) буцаана, зөвшөөрөгдсөн бол null.
 * Дараалал, мессеж нь src/server/actions/tasks.ts-ийн өмнөх inline шалгалттай ижил.
 */

import { resolveActor } from "@/lib/delegation/rules";

export type TaskActorView = {
  assignedTo: string;
  assignedBy: string;
  status: string;
};

/**
 * Q-44/Q-49: зөвшөөрөгдсөн шилжилтийн хүснэгт (серверийн нэг эх сурвалж).
 * `in_progress` нь авагчийн илгээлтээс бусад анхны үйлдлээр (сунгалтын хүсэлт) эсвэл дахин нээхэд
 * автоматаар тавигдана — тусдаа "эхлүүлэх" үйлдэл байхгүй (startTask хасагдсан).
 */
export const TASK_TRANSITIONS: Record<string, readonly string[]> = {
  new:         ["in_progress", "submitted", "cancelled"],
  in_progress: ["submitted", "cancelled"],
  submitted:   ["returned", "closed"],
  returned:    ["submitted", "cancelled"],
  closed:      ["in_progress"], // зөвхөн өгөгчийн reopenTask
  cancelled:   [],              // терминал
};

export function canTransitionTask(from: string, to: string): boolean {
  return TASK_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Авагчийн илгээлтээс бусад анхны үйлдэл: new → in_progress авто, бусад үед өөрчлөхгүй. */
export function autoStartStatus(status: string): "in_progress" | null {
  return status === "new" ? "in_progress" : null;
}

export function checkSubmitTask(sessionUserId: string, task: TaskActorView): string | null {
  if (task.assignedTo !== sessionUserId) return "Зөвхөн авагч биелэлт илгээж болно.";
  if (!canTransitionTask(task.status, "submitted")) {
    return "Одоогийн статусаас биелэлт илгээх боломжгүй.";
  }
  return null;
}

/**
 * RM-04: the task giver, or their active substitute — never when the substitute is the assignee
 * (would decide on their own work). `actingFor` = delegator ids the session user substitutes today.
 */
export function canActAsGiver(sessionUserId: string, task: Pick<TaskActorView, "assignedBy" | "assignedTo">, actingFor: readonly string[] = []): boolean {
  return resolveActor(sessionUserId, task.assignedBy, actingFor, task.assignedTo) !== null;
}

export function checkReturnTask(sessionUserId: string, task: TaskActorView, actingFor: readonly string[] = []): string | null {
  if (!canActAsGiver(sessionUserId, task, actingFor)) return "Зөвхөн өгөгч (эсвэл түүний орлогч) буцааж болно.";
  if (!canTransitionTask(task.status, "returned")) return "Зөвхөн илгээсэн даалгаврыг буцааж болно.";
  return null;
}

export function checkCloseTask(sessionUserId: string, task: TaskActorView, actingFor: readonly string[] = []): string | null {
  if (!canActAsGiver(sessionUserId, task, actingFor)) return "Зөвхөн өгөгч (эсвэл түүний орлогч) хааж болно.";
  if (!canTransitionTask(task.status, "closed")) return "Зөвхөн илгээсэн даалгаврыг хааж болно.";
  return null;
}

export function checkCancelTask(sessionUserId: string, task: TaskActorView): string | null {
  if (task.assignedBy !== sessionUserId) return "Зөвхөн өгөгч цуцалж болно.";
  if (!canTransitionTask(task.status, "cancelled")) {
    return "Зөвхөн шинэ, хийгдэж буй эсвэл буцаасан даалгаврыг цуцалж болно.";
  }
  return null;
}

/** Q-44: өгөгч хаасан даалгаврыг дахин нээнэ (closed → in_progress). Цуцалсан нь терминал. */
export function checkReopenTask(sessionUserId: string, task: TaskActorView): string | null {
  if (task.assignedBy !== sessionUserId) return "Зөвхөн өгөгч дахин нээж болно.";
  if (task.status !== "closed") return "Зөвхөн хаагдсан даалгаврыг дахин нээж болно.";
  return null;
}

export function checkRequestExtension(sessionUserId: string, task: TaskActorView): string | null {
  if (task.assignedTo !== sessionUserId) return "Зөвхөн авагч хугацаа сунгах хүсэлт гаргаж болно.";
  if (!["new", "in_progress", "returned"].includes(task.status)) {
    return "Одоогийн статусаас хүсэлт гаргах боломжгүй.";
  }
  return null;
}

/** Сунгалтын хүсэлт шийдвэрлэхэд: хүсэлт pending эсэх. */
export function checkExtensionPending(requestStatus: string): string | null {
  return requestStatus !== "pending" ? "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." : null;
}

/** Сунгалтын хүсэлтийг даалгаврыг өгөгч эсвэл түүний орлогч (RM-04, авагч биш) шийдвэрлэнэ. */
export function checkExtensionReviewer(
  sessionUserId: string,
  task: Pick<TaskActorView, "assignedBy" | "assignedTo">,
  actingFor: readonly string[] = [],
): string | null {
  return canActAsGiver(sessionUserId, task, actingFor) ? null : "Зөвхөн өгөгч (эсвэл түүний орлогч) хүсэлтийг шийдвэрлэж болно.";
}

/**
 * RM-04 / Q-36: change the assignee — the giver, their substitute, or `tasks:assign:org`.
 * Not on closed / cancelled tasks; the new assignee must differ.
 */
export function checkReassignTask(
  sessionUserId: string,
  task: TaskActorView,
  newAssigneeId: string,
  opts: { actingFor?: readonly string[]; orgWide?: boolean } = {},
): string | null {
  if (!opts.orgWide && !canActAsGiver(sessionUserId, task, opts.actingFor)) {
    return "Зөвхөн өгөгч (эсвэл түүний орлогч) авагчийг сольж болно.";
  }
  if (task.status === "closed" || task.status === "cancelled") return "Хаагдсан эсвэл цуцлагдсан даалгаврын авагчийг солих боломжгүй.";
  if (newAssigneeId === task.assignedTo) return "Шинэ авагч одоогийн авагчаас өөр байх ёстой.";
  return null;
}

/** Зөвшөөрөх үед хүсэлтэд дурдсан шинэ хугацаа өнгөрсөн эсэх (яг цагаар). */
export function checkApprovedExtensionDate(newDueDate: Date, now: Date): string | null {
  return newDueDate <= now
    ? "Хүсэлтэд дурдсан шинэ хугацаа аль хэдийн өнгөрсөн байна. Татгалзана уу."
    : null;
}

/** Байгууллагын хэмжээнд (дурын нэгжид) даалгавар өгөх эрх — Q-21 тодорхой эрх `tasks:assign:org`. */
export function hasOrgWideAssignPermission(perms: string[]): boolean {
  return perms.includes("tasks:assign:org");
}

/** Даалгаврын дэлгэрэнгүйг харах: тал мөн эсэх. */
export function isTaskParty(
  sessionUserId: string,
  task: { assignedBy: string; assignedTo: string },
): boolean {
  return task.assignedBy === sessionUserId || task.assignedTo === sessionUserId;
}

/** Талууд биш хүн даалгаврын дэлгэрэнгүйг харах эрх. */
export function hasTaskOverviewPermission(perms: string[]): boolean {
  return perms.includes("*") || perms.includes("tasks:assign");
}

/**
 * Нэгжийн хүрээний шалгалт (Q-31): хүрээнд багтах хүмүүс = хүрээний нэгжүүдэд аль нэг гишүүнчлэлтэй
 * (`usersInUnits`). Түүнд ороогүй бүх авагч — нэгжгүй хүн ч (TASK-004) — хүрээнээс гадуур.
 */
export function findOutOfScopeAssignees<T extends { id: string }>(
  assignees: T[],
  inScopeUserIds: Iterable<string>,
): T[] {
  const inScope = new Set(inScopeUserIds);
  return assignees.filter((u) => !inScope.has(u.id));
}

/** "Хугацаа дөхж байна" мэдэгдлийн үлдсэн хугацааны текст. */
export function formatDueSoonRemaining(dueDate: Date, now: Date): string {
  const totalMinutes = Math.max(1, Math.ceil((dueDate.getTime() - now.getTime()) / 60_000));
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 && m > 0 ? `${h} цаг ${m} минут`
       : h > 0            ? `${h} цаг`
       :                    `${m} минут`;
}
