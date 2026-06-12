import { z } from "zod";
import { m } from "./messages";

export const roleFormSchema = z.object({
  name:        z.string().min(1, m.required).max(100, m.max(100)),
  description: z.string().max(500, m.max(500)).optional().or(z.literal("")),
});

export type RoleFormValues = z.output<typeof roleFormSchema>;

export const setPermissionsSchema = z.object({
  permissionIds: z.array(z.string().uuid(m.uuid)),
});
