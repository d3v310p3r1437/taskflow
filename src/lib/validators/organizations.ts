import { z } from "zod";
import { m } from "./messages";

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const orgFormSchema = z.object({
  name:        z.string().min(1, m.required).max(255, m.max(255)),
  registerNo:  z.string().max(50, m.max(50)).optional().or(z.literal("")),
  brandColor:  z.string().regex(HEX_COLOR, m.hexColor).optional().or(z.literal("")),
  category:    z.string().optional().or(z.literal("")),
  isActive:    z.boolean(),
});

export type OrgFormValues = z.output<typeof orgFormSchema>;

export const orgCreateSchema = orgFormSchema.extend({
  logoUrl: z.string().url(m.url).optional().or(z.literal("")).or(z.undefined()),
  slug:    z.string().min(1, m.required),
});

export const orgUpdateSchema = orgFormSchema.extend({
  logoUrl: z.string().url(m.url).optional().or(z.literal("")).or(z.undefined()),
});

export type OrgCreateInput = z.output<typeof orgCreateSchema>;
export type OrgUpdateInput = z.output<typeof orgUpdateSchema>;

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .slice(0, 100);
}
