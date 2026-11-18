/**
 * Server-only: Гүйцэтгэлийн үнэлгээний OKR КОНТЕКСТ лавлагаа.
 *
 * 🔴 ЗАРЧИМ: OKR ахиц нь үнэлгээний ОНООНД НӨЛӨӨЛӨХГҮЙ — зөвхөн харах контекст.
 *   OKR нь эрмэлзэх (stretch) зорилго тул оноотой холбовол sandbagging үүснэ.
 *   Тиймээс энэ функц зөвхөн лавлагаа буцаана, ямар ч тооцоонд ОРОХГҮЙ.
 *
 * Тухайн ажилтны (level="user", ownerUserId=userId) зорилгуудыг үнэлгээний
 * хугацаатай ДАВХЦАХ мөчлөгүүдээс (олон мөчлөг нэгтгэж болно) авна.
 *
 * Ахиц: одоо байгаа progress.ts (keyResultProgress) + auto-progress.ts
 *   (resolveAutoKrValues) ДАХИН АШИГЛАНА. Ажилтны O нь шатлалын навч (rank
 *   хамгийн доод) тул objectiveProgress = өөрийн KR-уудын дундаж — дэд O
 *   fallback хэрэггүй. Авто KR-ийн тооцоо зөвхөн энэ ажилтны user-level O-д
 *   ажиллах тул хөнгөн (нэг хэрэглэгчээр хязгаарлагдана).
 */
import { db } from "@/db";
import { okrCycles, okrObjectives, okrKeyResults } from "@/db/schema/okr";
import { and, eq, inArray, lte, gte } from "drizzle-orm";
import { keyResultProgress } from "./progress";
import { resolveAutoKrValues } from "./auto-progress";

export type OkrEvalObjective = {
  id:       string;
  title:    string;
  status:   string;       // active | achieved | cancelled
  progress: number | null; // тооцоологдох KR байхгүй бол null → "—"
};

export type OkrEvalStats = {
  objectiveCount: number;      // тухайн ажилтны хамаарах O тоо (цуцлагдсаныг оруулаад)
  achievedCount:  number;      // status="achieved"
  avgProgress:    number | null; // cancelled хассан, тооцоологдох ахицын дундаж
  objectives:     OkrEvalObjective[]; // дэлгэрэнгүй жагсаалт (гарчиг + төлөв + ахиц)
};

const EMPTY: OkrEvalStats = {
  objectiveCount: 0,
  achievedCount:  0,
  avgProgress:    null,
  objectives:     [],
};

function avgOrNull(values: (number | null)[]): number | null {
  const nums = values.filter((v): v is number => v != null);
  if (nums.length === 0) return null;
  return Math.round(nums.reduce((s, v) => s + v, 0) / nums.length);
}

export async function getUserOkrEvalStats(
  orgId: string,
  userId: string,
  periodStart: string,
  periodEnd: string,
): Promise<OkrEvalStats> {
  // Давхцах мөчлөгүүд: cycle.period_start <= evalEnd AND cycle.period_end >= evalStart
  const cycles = await db
    .select({ id: okrCycles.id, periodStart: okrCycles.periodStart, periodEnd: okrCycles.periodEnd })
    .from(okrCycles)
    .where(
      and(
        eq(okrCycles.organizationId, orgId),
        lte(okrCycles.periodStart, periodEnd),
        gte(okrCycles.periodEnd, periodStart),
      ),
    );
  if (cycles.length === 0) return EMPTY;
  const cycleIds = cycles.map((c) => c.id);

  // Тухайн ажилтны (level="user") зорилгууд — давхцах мөчлөгүүдэд
  const objs = await db
    .select({
      id:          okrObjectives.id,
      cycleId:     okrObjectives.cycleId,
      level:       okrObjectives.level,
      ownerUnitId: okrObjectives.ownerUnitId,
      ownerUserId: okrObjectives.ownerUserId,
      title:       okrObjectives.title,
      status:      okrObjectives.status,
      sortOrder:   okrObjectives.sortOrder,
    })
    .from(okrObjectives)
    .where(
      and(
        eq(okrObjectives.organizationId, orgId),
        eq(okrObjectives.level, "user"),
        eq(okrObjectives.ownerUserId, userId),
        inArray(okrObjectives.cycleId, cycleIds),
      ),
    )
    .orderBy(okrObjectives.sortOrder);
  if (objs.length === 0) return EMPTY;

  const objIds = objs.map((o) => o.id);
  const krs = await db
    .select({
      id:           okrKeyResults.id,
      objectiveId:  okrKeyResults.objectiveId,
      unit:         okrKeyResults.unit,
      source:       okrKeyResults.source,
      autoMetric:   okrKeyResults.autoMetric,
      startValue:   okrKeyResults.startValue,
      targetValue:  okrKeyResults.targetValue,
      currentValue: okrKeyResults.currentValue,
    })
    .from(okrKeyResults)
    .where(
      and(
        eq(okrKeyResults.organizationId, orgId),
        inArray(okrKeyResults.objectiveId, objIds),
      ),
    );

  // Авто KR-уудын одоогийн утга — мөчлөгийн хугацаанд batch (зөвхөн энэ ажилтны
  // user-level O тул нэг хэрэглэгчээр хязгаарлагдана, N+1 гарахгүй).
  // OKR-003: an auto KR is measured over ITS cycle (as on the OKR page), not the evaluation period,
  // so the same KR shows the same value in both places.
  const autoValues = new Map<string, number | null>();
  for (const c of cycles) {
    const cObjs = objs.filter((o) => o.cycleId === c.id);
    if (cObjs.length === 0) continue;
    const cObjIds = new Set(cObjs.map((o) => o.id));
    const vals = await resolveAutoKrValues(
      orgId,
      cObjs.map((o) => ({ id: o.id, level: o.level, ownerUnitId: o.ownerUnitId, ownerUserId: o.ownerUserId })),
      krs.filter((k) => cObjIds.has(k.objectiveId)).map((k) => ({ id: k.id, objectiveId: k.objectiveId, source: k.source, autoMetric: k.autoMetric })),
      c.periodStart,
      c.periodEnd,
    );
    for (const [k, v] of vals) autoValues.set(k, v);
  }

  // KR ахиц objective-оор бүлэглэх (loadTree-тэй ижил логик)
  const krProgressByObj = new Map<string, (number | null)[]>();
  for (const k of krs) {
    const isAuto = k.source === "auto";
    const computed = isAuto ? autoValues.get(k.id) ?? null : Number(k.currentValue);
    const progress =
      computed == null
        ? null
        : keyResultProgress({
            unit:         k.unit,
            startValue:   k.startValue,
            targetValue:  k.targetValue,
            currentValue: computed,
          });
    if (!krProgressByObj.has(k.objectiveId)) krProgressByObj.set(k.objectiveId, []);
    krProgressByObj.get(k.objectiveId)!.push(progress);
  }

  // Ажилтны O нь навч (child O байхгүй) — ахиц = өөрийн KR дундаж.
  const objectives: OkrEvalObjective[] = objs.map((o) => ({
    id:       o.id,
    title:    o.title,
    status:   o.status,
    progress: avgOrNull(krProgressByObj.get(o.id) ?? []),
  }));

  const nonCancelled = objectives.filter((o) => o.status !== "cancelled");

  return {
    objectiveCount: objectives.length,
    achievedCount:  objectives.filter((o) => o.status === "achieved").length,
    avgProgress:    avgOrNull(nonCancelled.map((o) => o.progress)),
    objectives,
  };
}
