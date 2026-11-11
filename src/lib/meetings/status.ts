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

/** evaluateTarget шалгалт. evaluatorUserId/assigneeUserId дамжуулагддаг ч одоогоор шалгагдахгүй (MEET-007: өөрийгөө үнэлэх). */
export function checkEvaluate(input: {
  status: string;
  evaluatorUserId?: string;
  assigneeUserId?: string;
}): (Check & { isReEval?: boolean }) {
  if (input.status !== "submitted" && input.status !== "evaluated") {
    return { ok: false, error: "Зөвхөн илгээсэн биелэлтийг үнэлж болно." };
  }
  return { ok: true, isReEval: input.status === "evaluated" };
}

/** "Хугацаа хэтэрсэн": dueDate < today (yyyy-MM-dd харьцуулалт) ба үнэлэгдээгүй. */
export function isTargetOverdue(dueDate: string | null, status: string, today: string): boolean {
  return Boolean(dueDate && dueDate < today && status !== "evaluated");
}
