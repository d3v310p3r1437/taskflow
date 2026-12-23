import { z } from "zod";
import { m } from "./messages";
import { isValidDateStr } from "@/lib/utils/tz";
import { TRIP_TRANSPORTS } from "@/db/schema/trips";

export const MAX_TRIP_ATTACHMENTS = 5;
export const MAX_TRIP_MEMBERS = 50;

const day = z.string({ message: m.required }).min(1, m.required).refine(isValidDateStr, m.dateInvalid);
const text = (max: number) => z.string({ message: m.required }).trim().min(1, m.required).max(max, m.max(max));
const optionalText = (max: number) => z.string().trim().max(max, m.max(max)).optional().transform((v) => v || undefined);

export const tripAttachmentSchema = z.object({ fileUrl: z.string().min(1, m.required), fileName: z.string().min(1, m.required).max(255, m.max(255)) });

export const createTripSchema = z
  .object({
    destination: text(300),
    purpose: text(2000),
    startDate: day,
    endDate: day,
    transport: z.enum(TRIP_TRANSPORTS, { message: m.enum }),
    memberIds: z.array(z.string().uuid(m.uuid), { message: m.required })
      .min(1, "Томилолтоор явах ажилтан сонгоно уу.")
      .max(MAX_TRIP_MEMBERS, m.maxNumber(MAX_TRIP_MEMBERS))
      .transform((ids) => [...new Set(ids)]),
    // "" from an empty input means "not given", never 0
    costAmount: z.preprocess(
      (v) => (v === "" || v === null ? undefined : v),
      z.coerce.number({ message: m.number }).min(0, m.minNumber(0)).max(999_999_999_999, m.maxNumber(999_999_999_999)).optional(),
    ),
    costNote: optionalText(500),
  })
  .superRefine((v, ctx) => {
    if (v.endDate < v.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "Дуусах өдөр эхлэх өдрөөс хойш байх ёстой." });
  });
export type CreateTripInput = z.output<typeof createTripSchema>;

export const reviewTripSchema = z
  .object({ id: z.string().uuid(m.uuid), decision: z.enum(["approved", "rejected"], { message: m.enum }), note: optionalText(500) })
  .superRefine((v, ctx) => {
    if (v.decision === "rejected" && !v.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Татгалзсан шалтгаанаа бичнэ үү." });
  });

export const cancelTripSchema = z.object({ id: z.string().uuid(m.uuid), reason: text(500) });
export const reportTripSchema = z.object({
  id: z.string().uuid(m.uuid),
  report: text(5000),
  attachments: z.array(tripAttachmentSchema).max(MAX_TRIP_ATTACHMENTS, `Хамгийн ихдээ ${MAX_TRIP_ATTACHMENTS} файл хавсаргана.`).default([]),
});
