import { z } from "zod";
import { m } from "./messages";

const day = z.string().min(1, m.required).regex(/^\d{4}-\d{2}-\d{2}$/, m.dateInvalid);

/** RM-04: dated substitute. `delegatorId` omitted = the session user (self-service). */
export const createDelegationSchema = z.object({
  delegatorId: z.string().uuid(m.uuid).optional(),
  delegateId:  z.string().min(1, "Орлогчийг сонгоно уу.").uuid(m.uuid),
  startsOn:    day,
  endsOn:      day,
  note:        z.string().trim().max(500, m.max(500)).optional(),
}).refine((d) => d.endsOn >= d.startsOn, {
  message: "Дуусах огноо эхлэх огнооноос өмнө байж болохгүй.",
  path: ["endsOn"],
});

export type CreateDelegationInput = z.output<typeof createDelegationSchema>;
