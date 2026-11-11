// Судалгааны хариулах цонх (opens_at / closes_at) — survey-take.ts-аас гаргасан.

export function windowState(opensAt: Date | null, closesAt: Date | null, now: Date) {
  const notStarted = opensAt != null && now < opensAt;
  const closed     = closesAt != null && now > closesAt;
  return { notStarted, closed, windowOpen: !notStarted && !closed };
}
