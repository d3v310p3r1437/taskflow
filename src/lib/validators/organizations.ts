import { z } from "zod";

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const orgFormSchema = z.object({
  name: z.string().min(1, "Байгууллагын нэр оруулна уу.").max(255),
  registerNo: z.string().max(50).optional().or(z.literal("")),
  brandColor: z
    .string()
    .regex(HEX_COLOR, "Зөв өнгийн код оруулна уу (#rrggbb).")
    .optional()
    .or(z.literal("")),
  // No .default() — keep isActive strictly boolean so useForm types stay clean
  isActive: z.boolean(),
});

export type OrgFormValues = z.infer<typeof orgFormSchema>;

/** Server-side only: extends the form schema with resolved logo URL + slug */
export const orgCreateSchema = orgFormSchema.extend({
  logoUrl: z.string().url().optional().or(z.literal("")).or(z.undefined()),
  slug: z.string().min(1),
});

export const orgUpdateSchema = orgFormSchema.extend({
  logoUrl: z.string().url().optional().or(z.literal("")).or(z.undefined()),
});

export type OrgCreateInput = z.infer<typeof orgCreateSchema>;
export type OrgUpdateInput = z.infer<typeof orgUpdateSchema>;

/** Derive a URL-safe slug from an org name */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .slice(0, 100);
}
