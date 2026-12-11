"use server";

import { revalidatePath } from "next/cache";
import { activeLeaveColumns } from "@/lib/hr/active-leave-sql";
import { eq, and, sql, inArray, ne } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { db } from "@/db";
import { withOrg, withOrgOrSystem } from "@/db/with-org";
import {
  users,
  accounts,
  userOrgUnits,
  orgUnits,
  positions,
  employeeProfiles,
} from "@/db/schema";
import { requireAnyPermission, requirePermission, getSessionOrgId, isSuperAdmin, getUnitScopeIds, assertMayManageUser } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { revokeUserSessions } from "@/lib/auth/revoke";
import { parseRegisterNo, toDateInputValue } from "@/lib/utils/parse-register";
import { orgPeopleOrderBy } from "@/lib/utils/employee-order";
import { PRIMARY_SUBTYPES_SQL_LIST } from "@/lib/hr/appointment-subtype";
import { employeeCreateSchema, employeeUpdateSchema } from "@/lib/validators/employees";
import { m } from "@/lib/validators/messages";
import { isUserInUnitScope } from "@/server/queries/unit-scope";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { PENSION_BASIS_LABELS, normalizePensionBasis } from "@/lib/hr/pension-basis";

// ── Read ─────────────────────────────────────────────────────

export async function getEmployees() {
  const { session, grantedKeys } = await requireAnyPermission(["hr:read", "hr:read:unit"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();
  const isScoped = !superAdmin && !grantedKeys.includes("hr:read") && grantedKeys.includes("hr:read:unit");
  let scopeUnitIds: string[] | null = null;
  if (isScoped && orgId) {
    scopeUnitIds = await getUnitScopeIds(session.user.id, orgId);
    if (scopeUnitIds.length === 0) return [];
  }

  const rows = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      id:              users.id,
      organizationId:  users.organizationId,
      lastName:        users.lastName,
      firstName:       users.firstName,
      registerNo:      users.registerNo,
      email:           users.email,
      avatarUrl:       users.avatarUrl,
      isActive:        users.isActive,
      profileStatus:   employeeProfiles.profileStatus,
      gender:          employeeProfiles.gender,
      isForeign:       users.isForeign,
      foreignDocumentNumber: users.foreignDocumentNumber,
      orgUnitId:       userOrgUnits.orgUnitId,
      // Prefer user_org_units (primary); fall back to current primary appointment via
      // correlated subquery so multiple isCurrent rows never multiply output rows.
      primaryUnitName: sql<string | null>`COALESCE(${orgUnits.name}, (
        SELECT ou.name FROM employee_appointments ea
        JOIN org_units ou ON ou.id = ea.org_unit_id
        WHERE ea.employee_id = ${employeeProfiles.id}
          AND ea.is_current = true
          AND (ea.appointment_subtype IS NULL OR ea.appointment_subtype IN (${sql.raw(PRIMARY_SUBTYPES_SQL_LIST)}))
        LIMIT 1
      ))`,
      positionName: sql<string | null>`COALESCE(${positions.name}, (
        SELECT p.name FROM employee_appointments ea
        JOIN positions p ON p.id = ea.position_id
        WHERE ea.employee_id = ${employeeProfiles.id}
          AND ea.is_current = true
          AND (ea.appointment_subtype IS NULL OR ea.appointment_subtype IN (${sql.raw(PRIMARY_SUBTYPES_SQL_LIST)}))
        LIMIT 1
      ))`,
      // HR-007 / U-13: whom this person stands in for, and how (only cover subtypes count;
      // deterministic pick). The label is built from the subtype (coverLabel).
      coversName: sql<string | null>`(
        SELECT u2.last_name || ' ' || u2.first_name
        FROM employee_appointments ea2
        JOIN employee_profiles ep2 ON ep2.id = ea2.covers_user_id
        JOIN users u2 ON u2.id = ep2.user_id
        WHERE ea2.employee_id = ${employeeProfiles.id}
          AND ea2.is_current = true
          AND ea2.appointment_subtype IN ('tur_orlon','hunii_oron_tur','havsran')
        ORDER BY ea2.appointed_date DESC NULLS LAST, ea2.id
        LIMIT 1
      )`,
      // identical FROM/WHERE/ORDER BY as coversName → both come from the same appointment
      coversSubtype: sql<string | null>`(
        SELECT ea2.appointment_subtype
        FROM employee_appointments ea2
        JOIN employee_profiles ep2 ON ep2.id = ea2.covers_user_id
        JOIN users u2 ON u2.id = ep2.user_id
        WHERE ea2.employee_id = ${employeeProfiles.id}
          AND ea2.is_current = true
          AND ea2.appointment_subtype IN ('tur_orlon','hunii_oron_tur','havsran')
        ORDER BY ea2.appointed_date DESC NULLS LAST, ea2.id
        LIMIT 1
      )`,
      // HR-008: current long leave (type + expected end) of an absent person
      ...activeLeaveColumns(employeeProfiles.id, employeeProfiles.organizationId),
      // Q-38: who stands in for this (absent) person
      substituteName: sql<string | null>`(
        SELECT u3.last_name || ' ' || u3.first_name
        FROM employee_appointments ea3
        JOIN employee_profiles ep3 ON ep3.id = ea3.employee_id
        JOIN users u3 ON u3.id = ep3.user_id
        WHERE ea3.covers_user_id = ${employeeProfiles.id}
          AND ea3.is_current = true
          AND ea3.appointment_subtype IN ('tur_orlon','hunii_oron_tur','havsran')
        ORDER BY ea3.appointed_date DESC NULLS LAST, ea3.id
        LIMIT 1
      )`,
      substituteSubtype: sql<string | null>`(
        SELECT ea3.appointment_subtype
        FROM employee_appointments ea3
        JOIN employee_profiles ep3 ON ep3.id = ea3.employee_id
        JOIN users u3 ON u3.id = ep3.user_id
        WHERE ea3.covers_user_id = ${employeeProfiles.id}
          AND ea3.is_current = true
          AND ea3.appointment_subtype IN ('tur_orlon','hunii_oron_tur','havsran')
        ORDER BY ea3.appointed_date DESC NULLS LAST, ea3.id
        LIMIT 1
      )`,
    })
    .from(users)
    .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .leftJoin(
      userOrgUnits,
      and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true))
    )
    .leftJoin(orgUnits,  eq(userOrgUnits.orgUnitId,  orgUnits.id))
    .leftJoin(positions, eq(userOrgUnits.positionId, positions.id))
    .where(and(
      orgId ? eq(users.organizationId, orgId) : undefined,
      scopeUnitIds && scopeUnitIds.length > 0
        ? inArray(userOrgUnits.orgUnitId, scopeUnitIds)
        : undefined,
    ))
    .orderBy(...orgPeopleOrderBy()));

  return rows;
}

export async function getEmployeeById(id: string) {
  const { session, grantedKeys } = await requireAnyPermission(["hr:read", "hr:read:unit"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const isScoped = !superAdmin && !grantedKeys.includes("hr:read") && grantedKeys.includes("hr:read:unit");
  const orgId = superAdmin ? null : await getSessionOrgId();

  const [row] = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      id:              users.id,
      organizationId:  users.organizationId,
      lastName:        users.lastName,
      firstName:       users.firstName,
      registerNo:      users.registerNo,
      phone:           users.phone,
      email:           users.email,
      avatarUrl:       users.avatarUrl,
      isActive:        users.isActive,
      createdAt:       users.createdAt,
      isForeign:               users.isForeign,
      foreignDocumentNumber:   users.foreignDocumentNumber,
      // profile fields
      profileId:               employeeProfiles.id,
      citizenship:             employeeProfiles.citizenship,
      clanName:                employeeProfiles.clanName,
      gender:                  employeeProfiles.gender,
      birthDate:               employeeProfiles.birthDate,
      ethnicity:               employeeProfiles.ethnicity,
      birthProvince:           employeeProfiles.birthProvince,
      birthSum:                employeeProfiles.birthSum,
      permanentAddress:        employeeProfiles.permanentAddress,
      permanentLat:            employeeProfiles.permanentLat,
      permanentLng:            employeeProfiles.permanentLng,
      temporaryAddress:        employeeProfiles.temporaryAddress,
      phone2:                  employeeProfiles.phone2,
      emergencyContactName:    employeeProfiles.emergencyContactName,
      emergencyContactRelation:employeeProfiles.emergencyContactRelation,
      emergencyContactPhone:   employeeProfiles.emergencyContactPhone,
      maritalStatus:           employeeProfiles.maritalStatus,
      socialInsuranceNo:       employeeProfiles.socialInsuranceNo,
      pensionBasis:            employeeProfiles.pensionBasis,
      pensionEligibleDate:     employeeProfiles.pensionEligibleDate,
      profileStatus:           employeeProfiles.profileStatus,
      profilePhotoUrl:         employeeProfiles.photoUrl,
    })
    .from(users)
    .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .where(eq(users.id, id))
    .limit(1));

  if (!row) return null;
  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (row.organizationId !== orgId) return null;
    // HR-002: hr:read:unit only reaches employees whose primary unit is in the caller's scope
    if (isScoped && !(await isUserInUnitScope(session.user.id, orgId, row.id))) return null;
  }
  return row;
}

// ── Create ───────────────────────────────────────────────────

export async function createEmployee(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("hr:write");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgId = superAdmin
      ? ((formData.get("organizationId") as string) || (await getSessionOrgId()))
      : await getSessionOrgId();

    const raw = {
      lastName:                 formData.get("lastName"),
      firstName:                formData.get("firstName"),
      registerNo:               ((formData.get("registerNo") as string) ?? "").toUpperCase(),
      isForeign:                formData.get("isForeign") ?? undefined,
      foreignDocumentNumber:    formData.get("foreignDocumentNumber") || undefined,
      phone:                    formData.get("phone") || undefined,
      email:                    formData.get("email"),
      initialPassword:          formData.get("initialPassword"),
      citizenship:              formData.get("citizenship") || undefined,
      clanName:                 formData.get("clanName") || undefined,
      gender:                   formData.get("gender") || undefined,
      birthDate:                formData.get("birthDate") || undefined,
      ethnicity:                formData.get("ethnicity") || undefined,
      birthProvince:            formData.get("birthProvince") || undefined,
      birthSum:                 formData.get("birthSum") || undefined,
      permanentAddress:         formData.get("permanentAddress") || undefined,
      permanentLat:             formData.get("permanentLat") || undefined,
      permanentLng:             formData.get("permanentLng") || undefined,
      temporaryAddress:         formData.get("temporaryAddress") || undefined,
      phone2:                   formData.get("phone2") || undefined,
      emergencyContactName:     formData.get("emergencyContactName") || undefined,
      emergencyContactRelation: formData.get("emergencyContactRelation") || undefined,
      emergencyContactPhone:    formData.get("emergencyContactPhone") || undefined,
      maritalStatus:            formData.get("maritalStatus") || undefined,
      socialInsuranceNo:        formData.get("socialInsuranceNo") || undefined,
      pensionBasis:             formData.get("pensionBasis") || undefined,
      pensionEligibleDate:      formData.get("pensionEligibleDate") || undefined,
    };

    const parsed = employeeCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;

    // Эцсийн эх сурвалж: Монгол бол register-ээс parse, Гадаад бол формын огноо/хүйс.
    // Хоёуланд эцэст нь birth_date/gender багана л бөглөгдөнө.
    const regParsed = d.isForeign ? null : parseRegisterNo(d.registerNo ?? "");
    const birthDate = regParsed ? toDateInputValue(regParsed.birthDate) : (d.birthDate || null);
    const gender    = regParsed?.gender ?? d.gender ?? null;
    const registerNo = d.isForeign ? null : (d.registerNo || null);
    const foreignDocumentNumber = d.isForeign ? (d.foreignDocumentNumber || null) : null;

    // Hash before tx — CPU work, no DB connection needed
    const passwordHash = await hashPassword(d.initialPassword);

    // All three inserts in one transaction; uniqueness checks inside → no TOCTOU
    let created!: { id: string };
    try {
      created = await withOrg(orgId, async (tx) => {
        const [emailExists] = await tx
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.email}) = ${d.email}`)
          .limit(1);
        if (emailExists) throw new Error("DUP_EMAIL");

        // Регистр давхардлыг зөвхөн Монгол (register утгатай) үед шалгана
        if (registerNo) {
          const [regExists] = await tx
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.organizationId, orgId), eq(users.registerNo, registerNo)))
            .limit(1);
          if (regExists) throw new Error("DUP_REGISTER");
        }

        const [user] = await tx
          .insert(users)
          .values({
            organizationId: orgId,
            lastName:       d.lastName,
            firstName:      d.firstName,
            registerNo:     registerNo,
            isForeign:      d.isForeign,
            foreignDocumentNumber,
            birthDate,
            gender,
            phone:          d.phone || null,
            email:          d.email,
            name:           `${d.lastName} ${d.firstName}`,
            emailVerified:  false,
            isActive:       true,
            mustChangePassword: true,
          })
          .returning({ id: users.id });

        await tx.insert(accounts).values({
          id:          crypto.randomUUID(),
          userId:      user.id,
          accountId:   user.id,
          providerId:  "credential",
          password:    passwordHash,
        });

        await tx.insert(employeeProfiles).values({
          userId:                  user.id,
          organizationId:          orgId,
          citizenship:             d.citizenship || null,
          clanName:                d.clanName || null,
          gender,
          birthDate,
          ethnicity:               d.ethnicity || null,
          birthProvince:           d.birthProvince || null,
          birthSum:                d.birthSum || null,
          permanentAddress:        d.permanentAddress || null,
          permanentLat:            d.permanentLat ?? null,
          permanentLng:            d.permanentLng ?? null,
          temporaryAddress:        d.temporaryAddress || null,
          phone2:                  d.phone2 || null,
          emergencyContactName:    d.emergencyContactName || null,
          emergencyContactRelation:d.emergencyContactRelation || null,
          emergencyContactPhone:   d.emergencyContactPhone || null,
          maritalStatus:           d.maritalStatus || null,
          socialInsuranceNo:       d.socialInsuranceNo || null,
          pensionBasis:            d.pensionBasis ?? "general",
          pensionEligibleDate:     d.pensionBasis === "5.1.7" ? d.pensionEligibleDate || null : null,
          profileStatus:           "active",
        });

        return user;
      });
    } catch (err) {
      if (err instanceof Error && err.message === "DUP_EMAIL") {
        return { ok: false, error: m.duplicate("И-мэйл хаяг"), fieldErrors: { email: m.duplicate("И-мэйл хаяг") } };
      }
      if (err instanceof Error && err.message === "DUP_REGISTER") {
        return { ok: false, error: m.duplicate("Регистрийн дугаар"), fieldErrors: { registerNo: m.duplicate("Регистрийн дугаар") } };
      }
      throw err;
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "employee.created",
      targetType:     "user",
      targetId:       created.id,
      targetLabel:    `${d.lastName} ${d.firstName}`,
      summary:        `${d.lastName} ${d.firstName} ажилтан бүртгэгдлээ`,
    });

    revalidatePath("/hr");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    return { ok: false, error: "Алдаа гарлаа. Дахин оролдоно уу." };
  }
}

// ── Update ───────────────────────────────────────────────────

export async function updateEmployee(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requirePermission("hr:write");
    const superAdmin = await isSuperAdmin(session.user.id);
    await assertMayManageUser(session.user.id, id); // SEC-005

    const [current] = await db
      .select({ organizationId: users.organizationId, registerNo: users.registerNo, email: users.email })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Ажилтан олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ ажилтаны мэдээллийг засах эрх байхгүй." };
      }
    }

    const raw = {
      lastName:                 formData.get("lastName"),
      firstName:                formData.get("firstName"),
      registerNo:               ((formData.get("registerNo") as string) ?? "").toUpperCase(),
      isForeign:                formData.get("isForeign") ?? undefined,
      foreignDocumentNumber:    formData.get("foreignDocumentNumber") || undefined,
      phone:                    formData.get("phone") || undefined,
      email:                    formData.get("email"),
      citizenship:              formData.get("citizenship") || undefined,
      clanName:                 formData.get("clanName") || undefined,
      gender:                   formData.get("gender") || undefined,
      birthDate:                formData.get("birthDate") || undefined,
      ethnicity:                formData.get("ethnicity") || undefined,
      birthProvince:            formData.get("birthProvince") || undefined,
      birthSum:                 formData.get("birthSum") || undefined,
      permanentAddress:         formData.get("permanentAddress") || undefined,
      permanentLat:             formData.get("permanentLat") || undefined,
      permanentLng:             formData.get("permanentLng") || undefined,
      temporaryAddress:         formData.get("temporaryAddress") || undefined,
      phone2:                   formData.get("phone2") || undefined,
      emergencyContactName:     formData.get("emergencyContactName") || undefined,
      emergencyContactRelation: formData.get("emergencyContactRelation") || undefined,
      emergencyContactPhone:    formData.get("emergencyContactPhone") || undefined,
      maritalStatus:            formData.get("maritalStatus") || undefined,
      socialInsuranceNo:        formData.get("socialInsuranceNo") || undefined,
      pensionBasis:             formData.get("pensionBasis") || undefined,
      pensionEligibleDate:      formData.get("pensionEligibleDate") || undefined,
    };

    const parsed = employeeUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;

    // Эцсийн эх сурвалж: Монгол бол register-ээс parse, Гадаад бол формын огноо/хүйс.
    const regParsed = d.isForeign ? null : parseRegisterNo(d.registerNo ?? "");
    const birthDate = regParsed ? toDateInputValue(regParsed.birthDate) : (d.birthDate || null);
    const gender    = regParsed?.gender ?? d.gender ?? null;
    const registerNo = d.isForeign ? null : (d.registerNo || null);
    const foreignDocumentNumber = d.isForeign ? (d.foreignDocumentNumber || null) : null;

    // Email uniqueness (exclude self)
    if (d.email !== current.email) {
      const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(sql`lower(${users.email}) = ${d.email}`, ne(users.id, id)))
        .limit(1);
      if (taken) {
        return {
          ok: false,
          error: m.duplicate("И-мэйл хаяг"),
          fieldErrors: { email: m.duplicate("И-мэйл хаяг") },
        };
      }
    }

    // Register uniqueness within org (exclude self) — зөвхөн register утгатай (Монгол) үед
    if (registerNo && registerNo !== current.registerNo) {
      const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.organizationId, current.organizationId),
            eq(users.registerNo, registerNo)
          )
        )
        .limit(1);
      if (taken) {
        return {
          ok: false,
          error: m.duplicate("Регистрийн дугаар"),
          fieldErrors: { registerNo: m.duplicate("Регистрийн дугаар") },
        };
      }
    }

    // CODE-003 (8.3): users row + employee_profiles upsert commit together.
    let prevPension: { basis: string; date: string | null } | null = null;
    await withOrg(current.organizationId, async (tx) => {
      // Update users table
      await tx
        .update(users)
        .set({
          lastName:  d.lastName,
          firstName: d.firstName,
          registerNo:registerNo,
          isForeign: d.isForeign,
          foreignDocumentNumber,
          birthDate,
          gender,
          phone:     d.phone || null,
          email:     d.email,
          name:      `${d.lastName} ${d.firstName}`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, id));

      // Upsert employee_profiles
      const profilePayload = {
        userId:                  id,
        organizationId:          current.organizationId,
        citizenship:             d.citizenship || null,
        clanName:                d.clanName || null,
        gender,
        birthDate,
        ethnicity:               d.ethnicity || null,
        birthProvince:           d.birthProvince || null,
        birthSum:                d.birthSum || null,
        permanentAddress:        d.permanentAddress || null,
        permanentLat:            d.permanentLat ?? null,
        permanentLng:            d.permanentLng ?? null,
        temporaryAddress:        d.temporaryAddress || null,
        phone2:                  d.phone2 || null,
        emergencyContactName:    d.emergencyContactName || null,
        emergencyContactRelation:d.emergencyContactRelation || null,
        emergencyContactPhone:   d.emergencyContactPhone || null,
        maritalStatus:           d.maritalStatus || null,
        socialInsuranceNo:       d.socialInsuranceNo || null,
        // omitted pensionBasis → leave both columns as they are
        ...(d.pensionBasis !== undefined && {
          pensionBasis:          d.pensionBasis,
          pensionEligibleDate:   d.pensionBasis === "5.1.7" ? d.pensionEligibleDate || null : null,
        }),
        // HR-011: profile_status is never edited here — only the lifecycle actions change it
        // (terminate → archive, leave → on_leave/active, a new current primary appointment → active)
        updatedAt:               new Date(),
      };

      const [existing] = await tx
        .select({ id: employeeProfiles.id, pensionBasis: employeeProfiles.pensionBasis, pensionEligibleDate: employeeProfiles.pensionEligibleDate })
        .from(employeeProfiles)
        .where(eq(employeeProfiles.userId, id))
        .limit(1);
      prevPension = existing ? { basis: existing.pensionBasis, date: existing.pensionEligibleDate } : null;

      if (existing) {
        await tx
          .update(employeeProfiles)
          .set(profilePayload)
          .where(eq(employeeProfiles.userId, id));
      } else {
        await tx.insert(employeeProfiles).values({ ...profilePayload, profileStatus: "active" });
      }
    });

    void writeAuditLog({
      organizationId: current.organizationId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "employee.updated",
      targetType:     "user",
      targetId:       id,
      targetLabel:    `${d.lastName} ${d.firstName}`,
      summary:        `${d.lastName} ${d.firstName}-н мэдээлэл шинэчлэгдлээ`,
    });

    // RM-05: тэтгэврийн үндэслэлийн өөрчлөлтийг тусад нь мөшгинө (хуучин → шинэ)
    // assigned inside the withOrg callback — TS cannot see that
    const prev = prevPension as { basis: string; date: string | null } | null;
    const oldBasis = prev?.basis ?? "general";
    const oldDate  = prev?.date ?? null;
    const newBasis = d.pensionBasis ?? oldBasis;
    const newPensionDate = d.pensionBasis === undefined
      ? oldDate
      : d.pensionBasis === "5.1.7" ? d.pensionEligibleDate || null : null;
    if (oldBasis !== newBasis || oldDate !== newPensionDate) {
      void writeAuditLog({
        organizationId: current.organizationId,
        actorUserId:    session.user.id,
        actorName:      session.user.name ?? null,
        action:         "employee.pension_basis_changed",
        targetType:     "user",
        targetId:       id,
        targetLabel:    `${d.lastName} ${d.firstName}`,
        summary:        `Тэтгэврийн үндэслэл: ${PENSION_BASIS_LABELS[normalizePensionBasis(oldBasis)]} → ${PENSION_BASIS_LABELS[normalizePensionBasis(newBasis)]}`,
        metadata:       { from: oldBasis, to: newBasis, fromDate: oldDate, toDate: newPensionDate },
      });
    }

    revalidatePath("/hr");
    revalidatePath(`/hr/${id}`);
    void notify({
      organizationId: current.organizationId,
      userId:         id,
      actorId:        session.user.id,
      type:           "hr_profile_updated",
      title:          "Мэдээлэл шинэчлэгдлээ",
      body:           "Таны үндсэн мэдээлэл шинэчлэгдлээ",
      link:           "/my-profile",
    });
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: "Алдаа гарлаа. Дахин оролдоно уу." };
  }
}

// ── Toggle active ─────────────────────────────────────────────

export async function toggleEmployeeActive(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("hr:write");
    const superAdmin = await isSuperAdmin(session.user.id);
    await assertMayManageUser(session.user.id, id); // SEC-005

    const [current] = await db
      .select({ isActive: users.isActive, organizationId: users.organizationId })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Ажилтан олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ ажилтаны төлөвийг өөрчлөх эрх байхгүй." };
      }
    }

    const newIsActive = !current.isActive;
    await db
      .update(users)
      .set({ isActive: newIsActive, updatedAt: new Date() })
      .where(eq(users.id, id));
    if (!newIsActive) await revokeUserSessions([id]); // Q-23

    void writeAuditLog({
      organizationId: current.organizationId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         newIsActive ? "employee.activated" : "employee.deactivated",
      targetType:     "user",
      targetId:       id,
      summary:        `Ажилтан ${newIsActive ? "идэвхжүүлэгдлээ" : "идэвхгүй болгогдлоо"}`,
    });

    revalidatePath("/hr");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: "Алдаа гарлаа. Дахин оролдоно уу." };
  }
}
