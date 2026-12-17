import { z } from "zod";
import { m } from "./messages";

export const punchDirectionSchema = z.enum(["in", "out"], { message: m.required });
export type PunchWebInput = z.output<typeof punchDirectionSchema>;

export const monthSchema = z
  .string({ message: m.required })
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Сарын формат буруу байна (YYYY-MM).");
