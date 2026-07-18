import { z } from "zod";
import { m } from "./messages";
import { KPI_SOURCE, KPI_UNIT, KPI_SCOPE_TYPE } from "@/db/schema/kpi";
import { isAutoMetric } from "@/lib/kpi/metric-defs";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Огнооны формат буруу (yyyy-MM-dd).");

// KPI тодорхойлолт үүсгэх/засах
export const kpiDefinitionSchema = z
  .object({
    name:        z.string().trim().min(1, m.required).max(255, m.max(255)),
    description: z.string().trim().max(1000, m.max(1000)).optional().or(z.literal("")),
    source:      z.enum(KPI_SOURCE, { message: m.enum }),
    autoMetric:  z.string().optional().or(z.literal("")),
    unit:        z.enum(KPI_UNIT, { message: m.enum }),
    targetValue: z.coerce.number({ message: m.number }).positive("Зорилт 0-с их байх ёстой."),
    weight:      z.coerce.number({ message: m.number }).int(m.integer).min(0, m.minNumber(0)).max(100, m.maxNumber(100)),
    scopeType:   z.enum(KPI_SCOPE_TYPE, { message: m.enum }),
    scopeId:     z.string().uuid(m.uuid).optional().or(z.literal("")),
    sortOrder:   z.coerce.number({ message: m.number }).int(m.integer).min(0).default(0),
    isActive:    z.coerce.boolean().default(true),
  })
  // auto эх сурвалж бол хүчинтэй autoMetric заавал
  .refine((d) => d.source !== "auto" || (!!d.autoMetric && isAutoMetric(d.autoMetric)), {
    message: "Автомат эх сурвалжид хэмжигдэхүүн сонгоно уу.",
    path: ["autoMetric"],
  })
  // position/user scope бол scopeId заавал
  .refine((d) => d.scopeType === "all" || !!d.scopeId, {
    message: "Хамрах хүрээнд албан тушаал эсвэл ажилтан сонгоно уу.",
    path: ["scopeId"],
  });

export type KpiDefinitionInput = z.output<typeof kpiDefinitionSchema>;

// Гараар утга оруулах (manual KPI)
export const kpiValueSchema = z.object({
  kpiDefinitionId: z.string().uuid(m.uuid),
  userId:          z.string().uuid(m.uuid),
  periodStart:     isoDate,
  periodEnd:       isoDate,
  actualValue:     z.coerce.number({ message: m.number }).min(0, m.minNumber(0)),
  note:            z.string().trim().max(1000, m.max(1000)).optional().or(z.literal("")),
});

export type KpiValueInput = z.output<typeof kpiValueSchema>;
