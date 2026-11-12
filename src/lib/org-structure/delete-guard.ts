/** ORG-002: нэгж устгахаас өмнөх шалгалт (цэвэр логик). DB-д cascade-ээр устах өгөгдөл байвал хориглоно. */

export type UnitDeleteDependents = {
  children: number;
  members: number;          // user_org_units (томилгоо, үндсэн/менежер)
  briefings: number;        // safety_briefings (агуулгатай)
  leaveRules: number;       // leave_overlap_rules + leave_conflict_pairs
  announcementTargets: number;
};

/** Устгахыг хориглох шалтгаан (Монгол мессеж), устгаж болох бол null. */
export function checkUnitDeletable(d: UnitDeleteDependents): string | null {
  if (d.children > 0) {
    return "Энэ нэгжид харьяалагдах дэд нэгж байгаа тул устгах боломжгүй. " +
      "Эхлээд дэд нэгжүүдийг шилжүүлэх эсвэл устгана уу.";
  }
  const parts: string[] = [];
  if (d.members > 0) parts.push(`${d.members} ажилтны томилгоо`);
  if (d.briefings > 0) parts.push("ХАБЭА-н зааварчилгаа");
  if (d.leaveRules > 0) parts.push(`${d.leaveRules} амралтын давхцлын дүрэм`);
  if (d.announcementTargets > 0) parts.push(`${d.announcementTargets} зарлалын хүлээн авагч`);
  if (parts.length === 0) return null;
  return `Энэ нэгжид холбоотой өгөгдөл байгаа тул устгах боломжгүй (${parts.join(", ")}). ` +
    "Эхлээд шилжүүлэх эсвэл нэгжийг идэвхгүй болгоно уу.";
}
