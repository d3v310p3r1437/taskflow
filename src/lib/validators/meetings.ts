import { z } from "zod";
import { m } from "./messages";

export const meetingFormSchema = z.object({
  title:       z.string().min(1, m.required).max(255, m.max(255)),
  meetingDate: z.string().min(1, m.required),
  meetingNo:   z.string().max(100, m.max(100)).optional().or(z.literal("")).transform((v) => v || null),
  note:        z.string().max(5000, m.max(5000)).optional().or(z.literal("")).transform((v) => v || null),
});

export type MeetingFormValues = z.output<typeof meetingFormSchema>;

export const meetingCreateSchema = meetingFormSchema.extend({
  organizationId: z.string().uuid(m.uuid),
  createdBy:      z.string().uuid(m.uuid),
});

export const meetingUpdateSchema = meetingFormSchema;

export type MeetingCreateInput = z.output<typeof meetingCreateSchema>;

export const addMeetingTasksSchema = z.object({
  meetingId:   z.string().uuid(m.uuid),
  userIds:     z.array(z.string().uuid(m.uuid)).min(1, "Хамгийн багадаа 1 хүн сонгоно уу."),
  title:       z.string().min(1, m.required).max(255, m.max(255)),
  description: z.string().max(2000, m.max(2000)).optional().or(z.literal("")).transform((v) => v || null),
  dueDate:     z.string().optional().or(z.literal("")).transform((v) => v || null),
  priority:    z.enum(["low", "medium", "high", "urgent"], { message: m.enum }),
});

export type AddMeetingTasksInput = z.output<typeof addMeetingTasksSchema>;
