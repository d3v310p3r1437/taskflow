import { z } from "zod";
import { m } from "./messages";

export const taskFormSchema = z.object({
  title: z.string().min(1, m.required).max(255, m.max(255)),
  description: z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
  assignedTo: z.string().uuid(m.uuid),
  orgUnitId: z.preprocess(
    (v) => (!v || v === "") ? null : v,
    z.string().uuid(m.uuid).nullable()
  ),
  planItemId: z.preprocess(
    (v) => (!v || v === "") ? null : v,
    z.string().uuid(m.uuid).nullable()
  ),
  parentTaskId: z.preprocess(
    (v) => (!v || v === "") ? null : v,
    z.string().uuid(m.uuid).nullable()
  ),
  priority: z.enum(["low", "medium", "high", "urgent"], { message: m.enum }),
  status: z.enum(["todo", "in_progress", "review", "done", "cancelled"], { message: m.enum }),
  dueDate: z.string().optional().or(z.literal("")).transform((v) => v || null),
});

export type TaskFormValues = z.output<typeof taskFormSchema>;

export const taskCreateSchema = taskFormSchema.extend({
  organizationId: z.string().uuid(m.uuid),
  assignedBy: z.string().uuid(m.uuid),
});

export const taskUpdateSchema = taskFormSchema;

export type TaskCreateInput = z.output<typeof taskCreateSchema>;
export type TaskUpdateInput = z.output<typeof taskUpdateSchema>;

export const changeTaskStatusSchema = z.object({
  taskId: z.string().uuid(m.uuid),
  status: z.enum(["todo", "in_progress", "review", "done", "cancelled"], { message: m.enum }),
});

export const addTaskProgressSchema = z.object({
  taskId: z.string().uuid(m.uuid),
  progressPercent: z.coerce
    .number({ message: m.number })
    .int(m.integer)
    .min(0, m.minNumber(0))
    .max(100, m.maxNumber(100)),
  note: z.string().max(1000, m.max(1000)).optional().or(z.literal("")),
});

export type AddTaskProgressInput = z.output<typeof addTaskProgressSchema>;
