import { z } from "zod";
import { m } from "./messages";

export const upsertVisionSchema = z.object({
  visionContent:  z.string().max(50000, m.max(50000)),
  missionContent: z.string().max(50000, m.max(50000)),
});

export const upsertSafetyBriefingSchema = z.object({
  orgUnitId: z.string().min(1, m.required).uuid(m.uuid),
  content:   z.string().max(100000, m.max(100000)),
});

export type UpsertVisionInput          = z.output<typeof upsertVisionSchema>;
export type UpsertSafetyBriefingInput  = z.output<typeof upsertSafetyBriefingSchema>;
