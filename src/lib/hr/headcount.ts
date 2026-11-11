export type SnapshotRow = { profileStatus: string; cnt: number };

/** hr-dashboard.ts-ийн snapshot тооллого (ажиллагаа хэвээр). */
export function calcHeadcount(rows: SnapshotRow[]) {
  const statusMap = new Map(rows.map((r) => [r.profileStatus, r.cnt]));
  return {
    totalEmployees: rows.reduce((s, r) => s + r.cnt, 0),
    activeEmployees: statusMap.get("active") ?? 0,
    onLeaveEmployees: statusMap.get("on_leave") ?? 0,
    archivedEmployees: statusMap.get("archived") ?? 0,
  };
}
