/**
 * RM-04 / Q-36: pure rules for dated substitutes ("орлогч") — no DB / session.
 * A delegation is active on a UB calendar day when starts_on ≤ day ≤ ends_on and it is not revoked.
 * The substitute may act for the delegator (task giver, request assignee); the work stays with the
 * delegator. No chaining: only the delegator's own items, never what the delegator is substituting.
 */

export type DelegationWindow = { startsOn: string; endsOn: string; revokedAt: Date | string | null };

/** Active on `day` ("yyyy-MM-dd", UB). Dates compare as strings (ISO). */
export function isDelegationActive(d: DelegationWindow, day: string): boolean {
  return d.revokedAt === null && d.startsOn <= day && day <= d.endsOn;
}

/** Ended (past) — cannot be revoked any more, only shown in history. */
export function isDelegationPast(d: Pick<DelegationWindow, "endsOn">, day: string): boolean {
  return d.endsOn < day;
}

/** A substitute is temporary — longer arrangements belong in the org structure (appointment). */
export const MAX_DELEGATION_DAYS = 180;

/** Calendar days from a to b ("yyyy-MM-dd"). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);
}

export type DelegationInput = { delegatorId: string; delegateId: string; startsOn: string; endsOn: string };

/** Server-side checks beyond the Zod shape (Mongolian message or null). */
export function checkDelegationInput(input: DelegationInput, today: string): string | null {
  if (input.delegatorId === input.delegateId) return "Өөрийгөө орлогчоор томилох боломжгүй.";
  if (input.endsOn < input.startsOn) return "Дуусах огноо эхлэх огнооноос өмнө байж болохгүй.";
  if (input.endsOn < today) return "Өнгөрсөн хугацаанд орлогч томилох боломжгүй.";
  if (daysBetween(input.startsOn, input.endsOn) > MAX_DELEGATION_DAYS) {
    return `Орлолтын хугацаа ${MAX_DELEGATION_DAYS} хоногоос хэтрэхгүй.`;
  }
  return null;
}

/** Two windows of the same delegator overlap (one active substitute per person per day). */
export function windowsOverlap(a: Pick<DelegationWindow, "startsOn" | "endsOn">, b: Pick<DelegationWindow, "startsOn" | "endsOn">): boolean {
  return a.startsOn <= b.endsOn && b.startsOn <= a.endsOn;
}

/**
 * Who may act as the owner of an item (task giver / request assignee): the owner, or a user who is
 * currently substituting for them (`actingFor` = delegator ids active today). `excludeUserId` blocks
 * a conflict of interest — the substitute may not decide on an item where they are the other party
 * (e.g. close a task assigned to themselves). Returns null when not allowed.
 */
export function resolveActor(
  sessionUserId: string,
  ownerId: string,
  actingFor: readonly string[],
  excludeUserId?: string,
): { onBehalfOf: string | null } | null {
  if (ownerId === sessionUserId) return { onBehalfOf: null };
  if (!actingFor.includes(ownerId)) return null;
  if (excludeUserId && excludeUserId === sessionUserId) return null;
  return { onBehalfOf: ownerId };
}

/** "Б.Бат (Д.Доржийг орлон)" — the actor line in histories / audit. */
export function onBehalfLabel(actorName: string, onBehalfOfName: string | null | undefined): string {
  const other = onBehalfOfName?.trim();
  return other ? `${actorName} (${other}-г орлон)` : actorName;
}
