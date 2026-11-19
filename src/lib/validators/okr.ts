import { z } from "zod";
import { m } from "./messages";
import {
  OKR_PERIOD_TYPE, OKR_LEVEL, OKR_KR_UNIT, OKR_KR_SOURCE, OKR_OBJECTIVE_STATUS,
} from "@/db/schema/okr";
import { isAutoMetric } from "@/lib/kpi/metric-defs";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Огнооны формат буруу (yyyy-MM-dd).");
const optUuid = z.string().uuid(m.uuid).optional().or(z.literal(""));

// ── Мөчлөг ─────────────────────────────────────────────────────
export const okrCycleSchema = z
  .object({
    title:       z.string().trim().min(1, m.required).max(255, m.max(255)),
    periodType:  z.enum(OKR_PERIOD_TYPE, { message: m.enum }),
    periodStart: isoDate,
    periodEnd:   isoDate,
  })
  .refine((d) => d.periodStart <= d.periodEnd, {
    message: "Дуусах огноо эхлэхээс өмнө байж болохгүй.",
    path: ["periodEnd"],
  });
export type OkrCycleInput = z.output<typeof okrCycleSchema>;

/** OKR-001: reopening a closed cycle needs a reason (audit). */
export const okrReopenCycleSchema = z.object({
  reason: z.string().trim().min(1, m.required).max(1000, m.max(1000)),
});

// ── Зорилго ────────────────────────────────────────────────────
export const okrObjectiveSchema = z
  .object({
    cycleId:           z.string().uuid(m.uuid),
    level:             z.enum(OKR_LEVEL, { message: m.enum }),
    ownerUnitId:       optUuid,
    parentObjectiveId: optUuid,
    title:             z.string().trim().min(1, m.required).max(500, m.max(500)),
    description:       z.string().trim().max(2000, m.max(2000)).optional().or(z.literal("")),
    sortOrder:         z.coerce.number({ message: m.number }).int(m.integer).min(0).default(0),
  })
  // Нэгжийн зорилгод нэгж заавал (org/user — сервер шийднэ)
  .refine((d) => d.level !== "unit" || !!d.ownerUnitId, {
    message: "Нэгжийн зорилгод нэгж сонгоно уу.",
    path: ["ownerUnitId"],
  });
export type OkrObjectiveInput = z.output<typeof okrObjectiveSchema>;

export const okrObjectiveUpdateSchema = z.object({
  title:       z.string().trim().min(1, m.required).max(500, m.max(500)),
  description: z.string().trim().max(2000, m.max(2000)).optional().or(z.literal("")),
  sortOrder:   z.coerce.number({ message: m.number }).int(m.integer).min(0).default(0),
});
export type OkrObjectiveUpdateInput = z.output<typeof okrObjectiveUpdateSchema>;

export const okrObjectiveStatusSchema = z.object({
  status: z.enum(OKR_OBJECTIVE_STATUS, { message: m.enum }),
});

// ── Гол үр дүн (KR) ────────────────────────────────────────────
// Гар (source="manual") — currentValue-г checkin-ээр шинэчилнэ.
// Автомат (source="auto") — autoMetric сонгоно; unit нь метрикээс (сервер шийднэ),
//   currentValue тооцоолж гарна; start/target гараар (жишээ "60% → 90%").
const krBase = {
  title:        z.string().trim().min(1, m.required).max(500, m.max(500)),
  unit:         z.enum(OKR_KR_UNIT, { message: m.enum }),
  source:       z.enum(OKR_KR_SOURCE, { message: m.enum }).default("manual"),
  autoMetric:   z.string().trim().optional().or(z.literal("")),
  startValue:   z.coerce.number({ message: m.number }).default(0),
  targetValue:  z.coerce.number({ message: m.number }),
  currentValue: z.coerce.number({ message: m.number }).optional(),
  sortOrder:    z.coerce.number({ message: m.number }).int(m.integer).min(0).default(0),
};

// Эхлэл ≠ зорилт (0-д хуваахаас сэргийлэх); автомат бол хүчинтэй метрик шаардана.
const startTargetDiffer = (d: { unit: string; startValue: number; targetValue: number }) =>
  d.unit === "binary" || d.targetValue !== d.startValue;
const autoMetricValid = (d: { source: string; autoMetric?: string }) =>
  d.source !== "auto" || (!!d.autoMetric && isAutoMetric(d.autoMetric));

export const okrKeyResultSchema = z
  .object({ objectiveId: z.string().uuid(m.uuid), ...krBase })
  .refine(startTargetDiffer, { message: "Зорилтот утга эхлэлийн утгаас ялгаатай байх ёстой.", path: ["targetValue"] })
  .refine(autoMetricValid, { message: "Автомат хэмжигдэхүүн сонгоно уу.", path: ["autoMetric"] });
export type OkrKeyResultInput = z.output<typeof okrKeyResultSchema>;

// Засах — objectiveId шаардлагагүй (KR-ийн эзэн objective тогтмол).
export const okrKeyResultEditSchema = z
  .object(krBase)
  .refine(startTargetDiffer, { message: "Зорилтот утга эхлэлийн утгаас ялгаатай байх ёстой.", path: ["targetValue"] })
  .refine(autoMetricValid, { message: "Автомат хэмжигдэхүүн сонгоно уу.", path: ["autoMetric"] });
export type OkrKeyResultEditInput = z.output<typeof okrKeyResultEditSchema>;

// ── Ахиц шинэчлэх (checkin) ────────────────────────────────────
export const okrCheckinSchema = z.object({
  keyResultId: z.string().uuid(m.uuid),
  value:       z.coerce.number({ message: m.number }),
  note:        z.string().trim().max(1000, m.max(1000)).optional().or(z.literal("")),
});
export type OkrCheckinInput = z.output<typeof okrCheckinSchema>;
