import { z } from "zod";
import { m } from "./messages";

export const addPublicHolidaySchema = z.object({
  holidayDate: z.string().min(1, m.required).regex(/^\d{4}-\d{2}-\d{2}$/, m.dateInvalid),
  name:        z.string().min(1, m.required).max(200, m.max(200)),
});

export type AddPublicHolidayInput = z.output<typeof addPublicHolidaySchema>;
