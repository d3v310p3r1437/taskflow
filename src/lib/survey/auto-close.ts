// SURV-003 / Q-48 (3): closes_at өнгөрсөн нийтлэгдсэн судалгааг автоматаар "closed" болгоно.
// Job queue байхгүй тул lazy — жагсаалт/тайлан/бөглөх хуудас ачаалагдахад байгууллагаар sweep хийнэ
// (checkLeaveReturns-тэй ижил загвар). WHERE status='published' тул давтан/зэрэг ажилласан ч аюулгүй.
// "use server" биш — server action болж ил гарахгүй.

import { db } from "@/db";
import { and, eq, isNotNull, lt } from "drizzle-orm";
import { surveys } from "@/db/schema/survey";
import { writeAuditLog } from "@/lib/audit";

export async function closeExpiredSurveys(orgId: string): Promise<number> {
  try {
    const now = new Date();
    const closed = await db
      .update(surveys)
      .set({ status: "closed", updatedAt: now })
      .where(and(
        eq(surveys.organizationId, orgId),
        eq(surveys.status, "published"),
        isNotNull(surveys.closesAt),
        lt(surveys.closesAt, now),
      ))
      .returning({ id: surveys.id, title: surveys.title });
    for (const s of closed) {
      void writeAuditLog({
        organizationId: orgId,
        actorUserId:    null,
        actorName:      "Систем",
        action:         "survey.auto_closed",
        targetType:     "survey",
        targetId:       s.id,
        targetLabel:    s.title,
        summary:        `"${s.title}" судалгааны хаагдах хугацаа өнгөрсөн тул автоматаар хаагдлаа.`,
      });
    }
    return closed.length;
  } catch (err) {
    // Sweep алдаа нь хуудсыг унагахгүй — хариулах цонх windowState-ээр хаалттай хэвээр.
    console.error("[survey-auto-close] failed:", err);
    return 0;
  }
}
