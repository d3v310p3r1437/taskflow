import { z } from "zod";
import { m } from "./messages";
import { TASK_PRIORITY } from "@/db/schema/tasks";

export const createTasksSchema = z
  .object({
    title:         z.string().min(1, m.required),
    dueDate:       z.string().optional().or(z.literal("")),
    priority:      z.enum(TASK_PRIORITY, { error: m.enum }),
    assigneeIds:   z.array(z.string().uuid(m.uuid)).min(1, "Хамгийн нэг хүн сонгоно уу."),
    attachmentUrl: z.string().optional().or(z.literal("")),
  })
  .superRefine((data, ctx) => {
    if (data.dueDate) {
      const d = new Date(data.dueDate);
      if (isNaN(d.getTime())) {
        ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Огноо буруу форматтай байна" });
      } else if (d <= new Date()) {
        ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Өнгөрсөн огноо/цаг зааж болохгүй" });
      }
    }
  });

export type CreateTasksInput = z.output<typeof createTasksSchema>;
