import { pgTable, uuid, varchar, text, timestamp, date, doublePrecision, integer, boolean, index } from "drizzle-orm/pg-core";
import { orgIsolation } from "./rls";
import { organizations } from "./organizations";
import { users } from "./users";
import { statusCheck } from "./_status-check";
import { PENSION_BASIS } from "../../lib/hr/pension-basis";

export const employeeProfiles = pgTable("employee_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),

  citizenship:              varchar("citizenship", { length: 100 }),
  clanName:                 varchar("clan_name", { length: 100 }),
  gender:                   varchar("gender", { length: 10 }),
  birthDate:                date("birth_date"),
  ethnicity:                varchar("ethnicity", { length: 100 }),
  birthProvince:            varchar("birth_province", { length: 100 }),
  birthSum:                 varchar("birth_sum", { length: 100 }),
  permanentAddress:         text("permanent_address"),
  permanentLat:             doublePrecision("permanent_lat"),
  permanentLng:             doublePrecision("permanent_lng"),
  temporaryAddress:         text("temporary_address"),
  phone2:                   varchar("phone_2", { length: 20 }),
  emergencyContactName:     varchar("emergency_contact_name", { length: 100 }),
  emergencyContactRelation: varchar("emergency_contact_relation", { length: 100 }),
  emergencyContactPhone:    varchar("emergency_contact_phone", { length: 20 }),
  maritalStatus:            varchar("marital_status", { length: 20 }),
  socialInsuranceNo:        varchar("social_insurance_no", { length: 20 }),
  profileStatus:            varchar("profile_status", { length: 20 }).notNull().default("active"),
  photoUrl:                 text("photo_url"),

  // Ээлжийн амралтын эрх тооцоонд ашиглах талбарууд
  workCondition:      varchar("work_condition",       { length: 20 }).notNull().default("normal"),
  leaveExtraDays:     integer("leave_extra_days").notNull().default(0),
  isDisabledOrMinor:  boolean("is_disabled_or_minor").notNull().default(false),

  // RM-05 тэтгэврийн үндэслэл; 5.1.7 насгүй тул огноог ХН оруулна
  pensionBasis:        varchar("pension_basis", { length: 10 }).notNull().default("general"),
  pensionEligibleDate: date("pension_eligible_date"),

  // Нийгмийн фийдийн тохиргоо
  hideBirthday: boolean("hide_birthday").notNull().default(false),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("employee_profiles_org_idx").on(t.organizationId),
  statusCheck("employee_profiles_pension_basis_check", t.pensionBasis, PENSION_BASIS),
]);

export type EmployeeProfile    = typeof employeeProfiles.$inferSelect;
export type NewEmployeeProfile = typeof employeeProfiles.$inferInsert;
