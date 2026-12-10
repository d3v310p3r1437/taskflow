import { z } from "zod";
import { m } from "./messages";
import { TASK_PRIORITY } from "@/db/schema/tasks";
import { isValidDateStr, ubToday } from "@/lib/utils/tz";

/**
 * Q-51: a task deadline is a UB calendar date ("yyyy-MM-dd"); the server stores 23:59:59 UB of
 * that day, so it becomes overdue from the next day on. Today is allowed, the past is not.
 */
function checkDueDay(value: string, path: string, ctx: z.RefinementCtx): void {
  if (!isValidDateStr(value)) {
    ctx.addIssue({ code: "custom", path: [path], message: m.dateInvalid });
  } else if (value < ubToday()) {
    ctx.addIssue({ code: "custom", path: [path], message: m.datePast });
  }
}

/**
 * Даалгаврын хавсралт: хоосон, эсвэл серверт хуулсан `/uploads/tasks/{orgId}/{uuid}.{ext}` хэлбэр.
 * Байгууллага/өргөтгөлийг server action `parseOwnedUploadUrl`-аар дахин шалгана (гадаад линк хадгалахгүй).
 */
const TASK_UPLOAD_URL_RE =
  /^\/uploads\/tasks\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{1,8}$/i;
export const taskAttachmentUrlSchema = z
  .string()
  .max(1000, m.max(1000))
  .refine((v) => v === "" || TASK_UPLOAD_URL_RE.test(v), "Хавсралтын холбоос буруу байна.")
  .optional();

export const createTasksSchema = z
  .object({
    title:         z.string().min(1, m.required),
    dueDate:       z.string().optional().or(z.literal("")),
    priority:      z.enum(TASK_PRIORITY, { error: m.enum }),
    assigneeIds:   z.array(z.string().uuid(m.uuid)).min(1, m.minItems(1)),
    attachmentUrl: taskAttachmentUrlSchema,
  })
  .superRefine((data, ctx) => {
    if (data.dueDate) checkDueDay(data.dueDate, "dueDate", ctx);
  });

export type CreateTasksInput = z.output<typeof createTasksSchema>;

export const submitTaskSchema = z.object({
  taskId:        z.string().uuid(m.uuid),
  note:          z.string().min(1, m.required),
  attachmentUrl: taskAttachmentUrlSchema,
});

export const returnTaskSchema = z.object({
  taskId: z.string().uuid(m.uuid),
  note:   z.string().min(1, m.required),
});

/** RM-04 / Q-36: change the assignee (reason required — shown in the history and to both assignees). */
export const reassignTaskSchema = z.object({
  taskId:     z.string().uuid(m.uuid),
  assigneeId: z.string().uuid(m.uuid),
  reason:     z.string().trim().min(1, m.required).max(1000),
});
export type ReassignTaskInput = z.output<typeof reassignTaskSchema>;

export const closeTaskSchema = z.object({
  taskId:     z.string().uuid(m.uuid),
  starRating: z.coerce.number().int().min(1, m.required).max(5),
  note:       z.string().optional().or(z.literal("")),
});

export const cancelTaskSchema = z.object({
  taskId: z.string().uuid(m.uuid),
});

/** Q-44: хаасан даалгаврыг дахин нээх — шалтгаан заавал (audit). */
export const reopenTaskSchema = z.object({
  taskId: z.string().uuid(m.uuid),
  reason: z.string().trim().min(1, m.required).max(2000, m.max(2000)),
});

export type ReopenTaskInput = z.output<typeof reopenTaskSchema>;
export type SubmitTaskInput = z.output<typeof submitTaskSchema>;
export type ReturnTaskInput = z.output<typeof returnTaskSchema>;
export type CloseTaskInput  = z.output<typeof closeTaskSchema>;
export type CancelTaskInput = z.output<typeof cancelTaskSchema>;

export const requestExtensionSchema = z
  .object({
    taskId:     z.string().uuid(m.uuid),
    newDueDate: z.string().min(1, m.required),
    reason:     z.string().min(1, m.required),
  })
  .superRefine((data, ctx) => {
    checkDueDay(data.newDueDate, "newDueDate", ctx);
  });

export const reviewExtensionSchema = z.object({
  requestId:  z.string().uuid(m.uuid),
  action:     z.enum(["approved", "rejected"]),
  reviewNote: z.string().optional().or(z.literal("")),
});

export type RequestExtensionInput = z.output<typeof requestExtensionSchema>;
export type ReviewExtensionInput  = z.output<typeof reviewExtensionSchema>;
