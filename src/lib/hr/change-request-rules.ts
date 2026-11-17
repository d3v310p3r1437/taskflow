// Q-46 change-request rules (pure — shared by server actions and tests).

export type Snapshot = Record<string, string | null | undefined>;

const norm = (v: string | null | undefined) => (v ?? "").trim();

/**
 * HR-016 / Q-46(3): fields the employee's record changed on since the request was filed.
 * Compares the snapshot taken at request time (`oldPayload`) with the record now, field by field —
 * unrelated edits (photo, birthday privacy) never count. Union of keys so a first-time 1:1 record
 * (military, oldPayload `{}`) that appeared meanwhile is reported too.
 */
export function staleFields(oldPayload: Snapshot, current: Snapshot): string[] {
  const keys = new Set([...Object.keys(oldPayload), ...Object.keys(current)]);
  return [...keys].filter((k) => norm(oldPayload[k]) !== norm(current[k]));
}

/** Q-46(2): nobody reviews a request they filed or one about their own record. */
export function isOwnRequest(
  req: { requestedBy: string },
  ownerUserId: string | null | undefined,
  reviewerUserId: string,
): boolean {
  return req.requestedBy === reviewerUserId || ownerUserId === reviewerUserId;
}

/** Q-46(1): only the requester cancels, and only while pending. */
export function canCancel(req: { requestedBy: string; status: string }, userId: string): boolean {
  return req.requestedBy === userId && req.status === "pending";
}
