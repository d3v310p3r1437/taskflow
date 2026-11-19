/** Хурлын үүргийн төлөв шилжилтийн цэвэр шалгалт (server/actions/meetings.ts-аас гаргасан, ажиллагаа хэвээр). */

export type WriteMode =
  | { ok: true; mode: "draft" | "reedit" }
  | { ok: false; reason: "forbidden" | "state"; error: string };

/** writeFulfillment: эрх + төлөвөөс бичих горим. */
export function resolveWriteMode(input: {
  sessionUserId: string;
  assigneeUserId: string;
  delegatedToUserId: string | null;
  status: string;
  editAllowed: boolean;
}): WriteMode {
  const isAssignee = input.assigneeUserId === input.sessionUserId;
  const isDelegated = input.delegatedToUserId === input.sessionUserId;
  if (!isAssignee && !isDelegated) return { ok: false, reason: "forbidden", error: "Энэ үйлдлийг гүйцэтгэх эрх байхгүй." };
  if (input.status === "assigned") return { ok: true, mode: "draft" };
  if (input.status === "evaluated" && input.editAllowed) return { ok: true, mode: "reedit" };
  return { ok: false, reason: "state", error: "Энэ төлөвт байгаа биелэлтийг засах боломжгүй." };
}

export type Check = { ok: true } | { ok: false; error: string };

/** submitFulfillment шалгалт (дараалал хэвээр). */
export function checkSubmit(input: {
  sessionUserId: string;
  assigneeUserId: string;
  status: string;
  fulfillmentText: string | null;
}): Check {
  if (input.assigneeUserId !== input.sessionUserId) return { ok: false, error: "Зөвхөн хариуцагч биелэлтийг илгээж болно." };
  if (input.status !== "assigned") return { ok: false, error: "Энэ target аль хэдийн илгээгдсэн байна." };
  if (!input.fulfillmentText?.trim()) return { ok: false, error: "Биелэлт бичигдэх ёстой. Эхлээд биелэлтийн тайлбар бичнэ үү." };
  return { ok: true };
}

/** evaluateTarget шалгалт. MEET-007: хариуцагч эсвэл даатгагдсан мэргэжилтэн өөрийгөө үнэлэхгүй. */
export function checkEvaluate(input: {
  status: string;
  evaluatorUserId?: string;
  assigneeUserId?: string;
  delegatedToUserId?: string | null;
}): (Check & { isReEval?: boolean }) {
  if (isSelfEvaluation(input)) {
    return { ok: false, error: "Өөрт ногдсон эсвэл өөрт даатгагдсан үүргийг үнэлэх боломжгүй." };
  }
  if (input.status !== "submitted" && input.status !== "evaluated") {
    return { ok: false, error: "Зөвхөн илгээсэн биелэлтийг үнэлж болно." };
  }
  return { ok: true, isReEval: input.status === "evaluated" };
}

export function isSelfEvaluation(input: {
  evaluatorUserId?: string;
  assigneeUserId?: string;
  delegatedToUserId?: string | null;
}): boolean {
  if (!input.evaluatorUserId) return false;
  return input.evaluatorUserId === input.assigneeUserId || input.evaluatorUserId === input.delegatedToUserId;
}

/** MEET-008: бүх хурлыг харах — удирдах эсвэл үнэлэх эрхтэй хүн. */
export function canViewAllMeetings(perms: string[]): boolean {
  return perms.includes("*") || perms.includes("meeting:manage") || perms.includes("meeting:evaluate");
}

/** MEET-004 / Q-45: үнэлэгдсэн оноотой хурал/үүргийг устгахгүй (soft delete ч гэсэн). */
export function checkDeletable(evaluatedCount: number, what: "meeting" | "assignment"): Check {
  if (evaluatedCount > 0) {
    return {
      ok: false,
      error: what === "meeting"
        ? "Үнэлэгдсэн оноотой хурлыг устгах боломжгүй."
        : "Үнэлэгдсэн оноотой үүргийг устгах боломжгүй.",
    };
  }
  return { ok: true };
}

/** "Хугацаа хэтэрсэн": dueDate < today (yyyy-MM-dd харьцуулалт) ба үнэлэгдээгүй. */
export function isTargetOverdue(dueDate: string | null, status: string, today: string): boolean {
  return Boolean(dueDate && dueDate < today && status !== "evaluated");
}
