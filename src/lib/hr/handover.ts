// Q-35: handover list text for an employee who leaves (pure; counted in src/server/jobs/departures.ts).

export type OpenItems = { tasksAssigned: number; tasksGiven: number; meetingTargets: number; requests: number; okr: number };

export function handoverSummary(items: OpenItems): string | null {
  const parts = [
    items.tasksAssigned && `${items.tasksAssigned} хүлээн авсан даалгавар`,
    items.tasksGiven && `${items.tasksGiven} өгсөн даалгавар`,
    items.meetingTargets && `${items.meetingTargets} хурлын үүрэг`,
    items.requests && `${items.requests} хүсэлт`,
    items.okr && `${items.okr} хувийн OKR зорилго`,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}
