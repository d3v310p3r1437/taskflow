import { z } from "zod";
import { m } from "./messages";

const REGISTER_NO_REGEX = /^[А-ЯӨҮ]{2}[0-9]{8}$/;

export const userFormSchema = z.object({
  lastName:    z.string().min(1, m.required).max(100, m.max(100)),
  firstName:   z.string().min(1, m.required).max(100, m.max(100)),
  registerNo:  z
    .string()
    .min(1, m.required)
    .regex(REGISTER_NO_REGEX, m.registerNo),
  phone:       z.string().max(20, m.max(20)).optional().or(z.literal("")),
  email:       z.string().min(1, m.required).email(m.email),
  isActive:    z.boolean(),
});

export const userCreateSchema = userFormSchema.extend({
  initialPassword: z
    .string()
    .min(8, m.min(8))
    .max(100, m.max(100)),
});

export const userUpdateSchema = userFormSchema;

export type UserFormValues   = z.output<typeof userFormSchema>;
export type UserCreateValues = z.output<typeof userCreateSchema>;
export type UserUpdateValues = z.output<typeof userUpdateSchema>;
