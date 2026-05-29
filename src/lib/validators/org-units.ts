import { z } from "zod";
import { m } from "./messages";

export const ORG_UNIT_TYPES = ["branch", "department", "division", "office", "team"] as const;
export type OrgUnitType = (typeof ORG_UNIT_TYPES)[number];

export const ORG_UNIT_TYPE_LABELS: Record<OrgUnitType, string> = {
  branch: "Салбар",
  department: "Газар / Хэлтэс",
  division: "Алба",
  office: "Тасаг",
  team: "Баг",
};

export const orgUnitFormSchema = z.object({
  name:       z.string().min(1, m.required).max(255, m.max(255)),
  code:       z.string().max(50, m.max(50)).optional().or(z.literal("")),
  type:       z.enum(ORG_UNIT_TYPES, { error: m.enum }),
  parentId:   z.string().uuid(m.uuid).nullable().optional(),
  // z.coerce.number() handles FormData strings on the server and HTML input strings on the client.
  // Cast zodResolver<…> as Resolver<OrgUnitFormValues> in the form to avoid Zod v4 input-type mismatch.
  orderIndex: z.coerce.number({ error: m.number }).int(m.integer).min(0, m.minNumber(0)),
  isActive:   z.boolean(),
});

// Output type (after coercion) — use this as the useForm generic
export type OrgUnitFormValues = z.output<typeof orgUnitFormSchema>;
