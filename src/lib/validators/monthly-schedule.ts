import { z } from "zod";
import { m } from "./messages";

/** Нэг сарын хуваарийн бөөнөөр бичих нүдний дээд тоо (≈ 31 өдөр × 300 ажилтан). */
export const BULK_ENTRIES_MAX = 10_000;

export const bulkScheduleEntrySchema = z.object({
  employeeId:  z.string().uuid(m.uuid),
  workDate:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, m.dateInvalid),
  shiftTypeId: z.string().uuid(m.uuid).nullable(),
  isDayOff:    z.boolean({ error: m.required }),
  note:        z.string().max(500, m.max(500)).optional(),
});

export const bulkScheduleEntriesSchema = z
  .array(bulkScheduleEntrySchema)
  .max(BULK_ENTRIES_MAX, `Нэг удаад хамгийн ихдээ ${BULK_ENTRIES_MAX} нүд бичнэ.`);

export type BulkScheduleEntry = z.output<typeof bulkScheduleEntrySchema>;
