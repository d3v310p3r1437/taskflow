import { z } from "zod";
import { m } from "./messages";
import { TASK_PRIORITY } from "@/db/schema/tasks";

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
    if (data.dueDate) {
      const d = new Date(data.dueDate);
      if (isNaN(d.getTime())) {
        ctx.addIssue({ code: "custom", path: ["dueDate"], message: m.dateInvalid });
      } else if (d <= new Date()) {
        ctx.addIssue({ code: "custom", path: ["dueDate"], message: m.datePast });
      }
    }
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

export const closeTaskSchema = z.object({
  taskId:     z.string().uuid(m.uuid),
  starRating: z.coerce.number().int().min(1, m.required).max(5),
  note:       z.string().optional().or(z.literal("")),
});

export const cancelTaskSchema = z.object({
  taskId: z.string().uuid(m.uuid),
});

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
    const d = new Date(data.newDueDate);
    if (isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", path: ["newDueDate"], message: m.dateInvalid });
    } else if (d <= new Date()) {
      ctx.addIssue({ code: "custom", path: ["newDueDate"], message: m.datePast });
    }
  });

export const reviewExtensionSchema = z.object({
  requestId:  z.string().uuid(m.uuid),
  action:     z.enum(["approved", "rejected"]),
  reviewNote: z.string().optional().or(z.literal("")),
});

export type RequestExtensionInput = z.output<typeof requestExtensionSchema>;
export type ReviewExtensionInput  = z.output<typeof reviewExtensionSchema>;
