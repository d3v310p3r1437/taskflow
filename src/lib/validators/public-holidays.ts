import { z } from "zod";
import { m } from "./messages";

const dateStr = z.string().min(1, m.required).regex(/^\d{4}-\d{2}-\d{2}$/, m.dateInvalid);

export const addPublicHolidaySchema = z
  .object({
    startDate: dateStr,
    endDate:   dateStr,
    name:      z.string().min(1, m.required).max(200, m.max(200)),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: "Дуусах огноо эхлэх огнооноос өмнө байж болохгүй.",
    path:    ["endDate"],
  })
  .refine(
    (d) => {
      const diff =
        (new Date(d.endDate).getTime() - new Date(d.startDate).getTime()) /
        (1000 * 60 * 60 * 24);
      return diff <= 59;
    },
    {
      message: "Интервал 60 хоногоос хэтрэх боломжгүй.",
      path:    ["endDate"],
    },
  );

export const replacePublicHolidaySchema = z
  .object({
    ids:       z.array(z.string().uuid(m.uuid)).min(1, m.required),
    startDate: dateStr,
    endDate:   dateStr,
    name:      z.string().min(1, m.required).max(200, m.max(200)),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: "Дуусах огноо эхлэх огнооноос өмнө байж болохгүй.",
    path:    ["endDate"],
  })
  .refine(
    (d) => {
      const diff =
        (new Date(d.endDate).getTime() - new Date(d.startDate).getTime()) /
        (1000 * 60 * 60 * 24);
      return diff <= 59;
    },
    { message: "Интервал 60 хоногоос хэтрэх боломжгүй.", path: ["endDate"] },
  );

export type AddPublicHolidayInput     = z.output<typeof addPublicHolidaySchema>;
export type ReplacePublicHolidayInput = z.output<typeof replacePublicHolidaySchema>;
