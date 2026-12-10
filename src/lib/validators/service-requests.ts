import { z } from "zod";
import { m } from "./messages";

export const createRequestSchema = z.object({
  title:      z.string().min(1, m.required).max(255, m.max(255)),
  body:       z.string().min(1, m.required),
  assigneeId: z.string().min(1, "Хүлээн авагч сонгоно уу.").uuid(m.uuid),
  priority:   z.enum(["urgent", "normal", "low"], { message: m.enum }),
  attachments: z.array(z.object({
    fileUrl:  z.string().min(1),
    fileName: z.string().min(1),
    fileType: z.string(),
    fileSize: z.string(),
  })).optional(),
});

export const completeRequestSchema = z.object({
  completionNote: z.string().min(1, m.required).max(2000, m.max(2000)),
});

export const rejectRequestSchema = z.object({
  rejectionReason: z.string().min(1, m.required).max(2000, m.max(2000)),
});

/** Q-28 / REQ-004: хүлээн авагчийг солих (шалтгаан audit-д). */
export const reassignRequestSchema = z.object({
  assigneeId: z.string().min(1, "Хүлээн авагч сонгоно уу.").uuid(m.uuid),
  reason:     z.string().trim().min(1, m.required).max(2000, m.max(2000)),
});

export type CreateRequestInput   = z.output<typeof createRequestSchema>;
export type ReassignRequestInput = z.output<typeof reassignRequestSchema>;
export type CompleteRequestInput = z.output<typeof completeRequestSchema>;
export type RejectRequestInput   = z.output<typeof rejectRequestSchema>;
