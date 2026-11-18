import { z } from "zod";
import { m } from "./messages";
import { LETTER_BODY_MAX, LETTER_MAX_RECIPIENTS } from "@/lib/letters/rules";

export const LETTER_SELECTOR_TYPES = ["users", "positions", "units"] as const;
export type LetterSelectorType = (typeof LETTER_SELECTOR_TYPES)[number];

export const LETTER_SELECTOR_LABELS: Record<LetterSelectorType, string> = {
  users:     "Тодорхой ажилтнууд",
  positions: "Албан тушаалаар",
  units:     "Нэгжээр",
};

export const sendLetterSchema = z.object({
  subject:    z.string().min(1, m.required).max(500, m.max(500)),
  body:       z.string().min(1, "Захидлын агуулга хоосон байна.").max(LETTER_BODY_MAX, m.max(LETTER_BODY_MAX)),
  targetType: z.enum(["users", "positions", "units"], { error: m.enum }),
  targetIds:  z.array(z.string().uuid(m.uuid))
    .min(1, "Хүлээн авагч сонгоно уу.")
    .max(LETTER_MAX_RECIPIENTS, `Хамгийн ихдээ ${LETTER_MAX_RECIPIENTS} сонголт хийнэ.`),
});

export type SendLetterInput = z.output<typeof sendLetterSchema>;
