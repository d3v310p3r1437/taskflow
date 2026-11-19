import { z } from "zod";
import { m } from "./messages";

const REGISTER_NO_REGEX = /^[А-ЯӨҮ]{2}[0-9]{8}$/;

// FormData-аас "true"/"false" мөр эсвэл boolean-ыг хүлээж авна. Байхгүй → false.
const boolFromForm = z.preprocess(
  (v) => v === true || v === "true" || v === "1",
  z.boolean(),
);

export const userFormSchema = z.object({
  lastName:    z.string().min(1, m.required).max(100, m.max(100)),
  firstName:   z.string().min(1, m.required).max(100, m.max(100)),
  // Монгол: register заавал + формат. Гадаад: register хоосон, баримт optional.
  isForeign:   boolFromForm,
  registerNo:  z.string().max(20, m.max(20)).optional().or(z.literal("")),
  foreignDocumentNumber: z.string().max(50, m.max(50)).optional().or(z.literal("")),
  // Монгол бол register-ээс тодорхойлно, Гадаад бол гараар (заавал)
  gender:      z.union([z.enum(["male", "female"]), z.literal("")]).optional(),
  birthDate:   z.string().max(10, m.max(10)).optional().or(z.literal("")),
  phone:       z.string().max(20, m.max(20)).optional().or(z.literal("")),
  email:       z.string().trim().toLowerCase().min(1, m.required).email(m.email), // AUTH-006
  isActive:    z.boolean(),
});

// Монгол → register заавал+формат. Гадаад → төрсөн огноо/хүйс заавал.
function refineUserCitizenship(
  d: { isForeign: boolean; registerNo?: string; birthDate?: string; gender?: string },
  ctx: z.RefinementCtx,
) {
  if (d.isForeign) {
    if (!d.birthDate) ctx.addIssue({ code: "custom", path: ["birthDate"], message: m.required });
    if (!d.gender)    ctx.addIssue({ code: "custom", path: ["gender"],    message: m.required });
  } else {
    if (!d.registerNo) {
      ctx.addIssue({ code: "custom", path: ["registerNo"], message: m.required });
    } else if (!REGISTER_NO_REGEX.test(d.registerNo)) {
      ctx.addIssue({ code: "custom", path: ["registerNo"], message: m.registerNo });
    }
  }
}

export const userCreateSchema = userFormSchema
  .extend({
    initialPassword: z.string().min(8, m.min(8)).max(100, m.max(100)),
  })
  .superRefine(refineUserCitizenship);

export const userUpdateSchema = userFormSchema.superRefine(refineUserCitizenship);

export type UserFormValues   = z.output<typeof userFormSchema>;
export type UserCreateValues = z.output<typeof userCreateSchema>;
export type UserUpdateValues = z.output<typeof userUpdateSchema>;
