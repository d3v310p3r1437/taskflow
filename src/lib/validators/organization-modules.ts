import { z } from "zod";
import { MODULE_KEYS } from "@/lib/modules/registry";
import { m } from "./messages";

/** RM-23: super-admin switches one module of one organization on/off. */
export const setModuleSchema = z.object({
  organizationId: z.string().uuid(m.uuid),
  moduleKey: z.enum(MODULE_KEYS, { message: "Зөв модуль сонгоно уу." }),
  enabled: z.boolean({ message: m.required }),
});
export type SetModuleInput = z.output<typeof setModuleSchema>;

export const orgIdInputSchema = z.object({ id: z.string().uuid(m.uuid) });

export const openItemsInputSchema = z.object({
  id: z.string().uuid(m.uuid),
  moduleKey: z.enum(MODULE_KEYS, { message: "Зөв модуль сонгоно уу." }),
});

/** Modules switched off from the start when an organization is created (none = everything on). */
export const orgDisabledModulesSchema = z
  .array(z.enum(MODULE_KEYS, { message: "Зөв модуль сонгоно уу." }))
  .transform((keys) => [...new Set(keys)]);
