import type { InferSelectModel } from "drizzle-orm";
import type {
  organizations,
  unitTypes,
  orgUnits,
  positions,
  users,
  roles,
  permissions,
  meetings,
  meetingAssignments,
  meetingAssignmentTargets,
} from "@/db/schema";

export type Organization = InferSelectModel<typeof organizations>;
export type UnitType     = InferSelectModel<typeof unitTypes>;
export type OrgUnit      = InferSelectModel<typeof orgUnits>;
export type OrgUnitWithCounts = OrgUnit & { memberCount: number; managerCount: number };
export type Position     = InferSelectModel<typeof positions>;
export type User         = InferSelectModel<typeof users>;
export type Role         = InferSelectModel<typeof roles>;
export type Permission   = InferSelectModel<typeof permissions>;

export type Meeting                 = InferSelectModel<typeof meetings>;
export type MeetingAssignment       = InferSelectModel<typeof meetingAssignments>;
export type MeetingAssignmentTarget = InferSelectModel<typeof meetingAssignmentTargets>;
