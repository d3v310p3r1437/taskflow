import { z } from "zod";
import { m } from "./messages";
import { TASK_PRIORITY } from "@/db/schema/tasks";

export const createTasksSchema = z.object({
  title:         z.string().min(1, m.required).max(500, m.max(500)),
  description:   z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
  dueDate:       z.string().optional().or(z.literal("")),
  priority:      z.enum(TASK_PRIORITY, { error: m.enum }),
  assigneeIds:   z
    .array(z.string().uuid(m.uuid))
    .min(1, "Хамгийн нэг хүн сонгоно уу."),
  attachmentUrl: z.string().url(m.url).optional().or(z.literal("")),
});

export type CreateTasksInput = z.output<typeof createTasksSchema>;
