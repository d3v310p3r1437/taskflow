import { z } from "zod";
import { m } from "@/lib/validators/messages";
import { ANNOUNCEMENT_AUDIENCE, ANNOUNCEMENT_PRIORITY } from "@/db/schema/announcements";

export const announcementSchema = z.object({
  title:         z.string().min(1, m.required).max(500, m.max(500)),
  content:       z.string().min(1, m.required),
  audienceType:  z.enum(ANNOUNCEMENT_AUDIENCE, { error: m.enum }),
  targetIds:     z.array(z.string().uuid(m.uuid)).default([]),
  priority:      z.enum(ANNOUNCEMENT_PRIORITY, { error: m.enum }).default("normal"),
  isPinned:      z.boolean().default(false),
  expiresAt:     z.string().nullable().optional(),
  attachmentUrl: z.string().nullable().optional(),
});

export type AnnouncementFormValues = z.output<typeof announcementSchema>;

export const updateAnnouncementSchema = announcementSchema;
export type UpdateAnnouncementFormValues = z.output<typeof updateAnnouncementSchema>;
