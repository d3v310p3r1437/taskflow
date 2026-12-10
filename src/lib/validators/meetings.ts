import { z } from "zod";
import { m } from "./messages";

export const createMeetingSchema = z.object({
  title:       z.string().min(1, m.required).max(255, m.max(255)),
  meetingDate: z.string().min(1, m.required),
  meetingNo:   z.string().max(100, m.max(100)).optional().or(z.literal("")),
  note:        z.string().optional().or(z.literal("")),
});
export type CreateMeetingInput = z.output<typeof createMeetingSchema>;

export const updateMeetingSchema = createMeetingSchema;
export type UpdateMeetingInput = z.output<typeof updateMeetingSchema>;

const recipientSchema = z.object({
  type: z.enum(["position", "user"]),
  id:   z.string().uuid(m.uuid),
});

export const addAssignmentSchema = z.object({
  meetingId:  z.string().uuid(m.uuid),
  content:    z.string().min(1, m.required),
  dueDate:    z.string().optional().or(z.literal("")),
  recipients: z.array(recipientSchema).min(1, m.minItems(1)),
});
export type AddAssignmentInput = z.output<typeof addAssignmentSchema>;

export const updateAssignmentSchema = z.object({
  content: z.string().min(1, m.required),
  dueDate: z.string().optional().or(z.literal("")),
});
export type UpdateAssignmentInput = z.output<typeof updateAssignmentSchema>;

export const addTargetsSchema = z.object({
  recipients: z.array(recipientSchema).min(1, m.minItems(1)),
});
export type AddTargetsInput = z.output<typeof addTargetsSchema>;

export const writeFulfillmentSchema = z.object({
  text: z.string().min(1, m.required),
});
export type WriteFulfillmentInput = z.output<typeof writeFulfillmentSchema>;

export const delegateFulfillmentSchema = z.object({
  specialistUserId: z.string().uuid(m.uuid),
});
export type DelegateFulfillmentInput = z.output<typeof delegateFulfillmentSchema>;

export const evaluateTargetSchema = z.object({
  // "" must not coerce to 0 (an empty field silently saved a 0% evaluation) — RM-18 review.
  score: z.preprocess((v) => (v === "" || v == null ? undefined : v),
    z.coerce.number({ error: m.required }).int().min(0, "0-с багагүй байна.").max(100, "100-с ихгүй байна.")),
  note:  z.string().optional().or(z.literal("")),
});
export type EvaluateTargetInput = z.output<typeof evaluateTargetSchema>;
