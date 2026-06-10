import { z } from "zod";

export const contactAddressSchema = z.object({
  phone2:                   z.string().max(20, "Утасны дугаар хэт урт").optional(),
  emergencyContactName:     z.string().max(100, "Нэр хэт урт").optional(),
  emergencyContactRelation: z.string().max(100, "Хамаарлын тайлбар хэт урт").optional(),
  emergencyContactPhone:    z.string().max(20, "Утасны дугаар хэт урт").optional(),
  permanentAddress:         z.string().max(500, "Хаяг хэт урт").optional(),
  temporaryAddress:         z.string().max(500, "Хаяг хэт урт").optional(),
});

export type ContactAddressPayload = z.infer<typeof contactAddressSchema>;
