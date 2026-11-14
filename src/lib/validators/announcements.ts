import { z } from "zod";
import { m } from "@/lib/validators/messages";
import { isValidDateStr } from "@/lib/utils/tz";
import { ANNOUNCEMENT_AUDIENCE, ANNOUNCEMENT_PRIORITY } from "@/db/schema/announcements";

export const announcementSchema = z.object({
  title:         z.string().min(1, m.required).max(500, m.max(500)),
  content:       z.string().min(1, m.required),
  audienceType:  z.enum(ANNOUNCEMENT_AUDIENCE, { error: m.enum }),
  targetIds:     z.array(z.string().uuid(m.uuid)).default([]),
  priority:      z.enum(ANNOUNCEMENT_PRIORITY, { error: m.enum }).default("normal"),
  isPinned:      z.boolean().default(false),
  // ANN-006: a UB calendar date; stored as 23:59:59 UB of that day (Q-51).
  expiresAt:     z.string().refine(isValidDateStr, m.dateInvalid).nullable().optional(),
  attachmentUrl: z.string().nullable().optional(),
});

export type AnnouncementFormValues = z.output<typeof announcementSchema>;

export const updateAnnouncementSchema = announcementSchema;
export type UpdateAnnouncementFormValues = z.output<typeof updateAnnouncementSchema>;
