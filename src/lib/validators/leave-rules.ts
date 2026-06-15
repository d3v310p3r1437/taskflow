import { z } from "zod";
import { m } from "./messages";

export const setMaxConcurrentSchema = z.object({
  orgUnitId: z.string().uuid(m.uuid),
  maxConcurrent: z.preprocess(
    (v) => (v === "" || v === null || v === undefined) ? null : v,
    z.coerce.number().int(m.integer).min(1, m.minNumber(1)).nullable(),
  ),
});
export type SetMaxConcurrentInput = z.output<typeof setMaxConcurrentSchema>;

export const addConflictPairSchema = z.object({
  orgUnitId:  z.string().uuid(m.uuid),
  profileId1: z.string().uuid({ message: "Ажилтан 1 сонгоно уу" }),
  profileId2: z.string().uuid({ message: "Ажилтан 2 сонгоно уу" }),
  note:       z.string().max(200, m.max(200)).optional(),
}).refine((d) => d.profileId1 !== d.profileId2, {
  message: "Адил ажилтан сонгох боломжгүй",
  path: ["profileId2"],
});
export type AddConflictPairInput = z.output<typeof addConflictPairSchema>;
