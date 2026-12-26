import { z } from "zod";
import { isPushEndpoint, PUSH_CATEGORIES } from "@/lib/push/rules";

const bad = "Энэ browser-ийн бүртгэл буруу байна.";
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().max(1000, bad).refine(isPushEndpoint, bad),
  keys: z.object({
    p256dh: z.string().regex(/^[\w-]{80,100}=*$/, bad),
    auth: z.string().regex(/^[\w-]{20,30}=*$/, bad),
  }),
});
const hour = z.coerce.number({ message: "Цаг сонгоно уу." }).int("Цаг сонгоно уу.").min(0, "Цаг сонгоно уу.").max(23, "Цаг сонгоно уу.");
export const pushPreferencesSchema = z.object({
  muted: z.array(z.enum(PUSH_CATEGORIES, { message: "Мэдэгдлийн төрөл буруу байна." })).max(PUSH_CATEGORIES.length, "Мэдэгдлийн төрөл буруу байна."),
  /** null = no quiet time */
  quiet: z.object({ from: hour, to: hour }).refine((q) => q.from !== q.to, { message: "Эхлэх, дуусах цаг өөр байна.", path: ["to"] }).nullable(),
});
