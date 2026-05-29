import type { InferSelectModel } from "drizzle-orm";
import type {
  organizations,
  orgUnits,
  positions,
  users,
  roles,
  permissions,
} from "@/db/schema";

export type Organization = InferSelectModel<typeof organizations>;
export type OrgUnit = InferSelectModel<typeof orgUnits>;
export type Position = InferSelectModel<typeof positions>;
export type User = InferSelectModel<typeof users>;
export type Role = InferSelectModel<typeof roles>;
export type Permission = InferSelectModel<typeof permissions>;
