import { Users, LayoutGrid, Briefcase } from "lucide-react";
import { db } from "@/db";
import {
  users, orgUnits, positions, unitTypes, userOrgUnits,
  employeeProfiles, employeeAppointments,
} from "@/db/schema";
import { POSITION_TYPE_LABELS } from "@/db/schema/employee-employment";
import { eq, and, count, or, isNull, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getSessionOrgId } from "@/lib/rbac";
import { MetricCard } from "./_components/MetricCard";

export default async function DashboardPage() {
  const orgId = await getSessionOrgId();

  // Alias for fallback appointment position
  const aptPositions = alias(positions, "apt_positions");

  // COALESCE: userOrgUnits.positionId → appointment positionId (getEmployees()-тай нэгэн адил)
  const posTypeExpr = sql<string | null>`COALESCE(${positions.positionType}, ${aptPositions.positionType})`;

  const [empRow, unitRow, posRow, unitBreakdownRows, posBreakdownRows, empByPosTypeRows] = await Promise.all([
    db.select({ c: count() }).from(users).where(and(eq(users.organizationId, orgId), eq(users.isActive, true))),
    db.select({ c: count() }).from(orgUnits).where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true))),
    db.select({ c: count() }).from(positions).where(eq(positions.organizationId, orgId)),
    db
      .select({ typeName: unitTypes.name, c: count() })
      .from(orgUnits)
      .leftJoin(unitTypes, eq(orgUnits.unitTypeId, unitTypes.id))
      .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
      .groupBy(unitTypes.name)
      .orderBy(unitTypes.name),
    db
      .select({ positionType: positions.positionType, c: count() })
      .from(positions)
      .where(eq(positions.organizationId, orgId))
      .groupBy(positions.positionType),
    // Идэвхтэй ажилчдыг position type-аар задлах
    // userOrgUnits.positionId → fallback: isCurrent appointment-ийн position
    db
      .select({ positionType: posTypeExpr, c: count() })
      .from(users)
      .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
      .leftJoin(positions, eq(userOrgUnits.positionId, positions.id))
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .leftJoin(
        employeeAppointments,
        and(
          eq(employeeAppointments.employeeId, employeeProfiles.id),
          eq(employeeAppointments.isCurrent, true),
          or(
            isNull(employeeAppointments.appointmentSubtype),
            inArray(employeeAppointments.appointmentSubtype, ["undsen", "geree", "turshilt"])
          )
        )
      )
      .leftJoin(aptPositions, eq(employeeAppointments.positionId, aptPositions.id))
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
      .groupBy(posTypeExpr),
  ]);

  const employeeCount = Number(empRow[0]?.c ?? 0);
  const unitCount     = Number(unitRow[0]?.c ?? 0);
  const positionCount = Number(posRow[0]?.c ?? 0);

  const UNIT_TYPE_ORDER = ["Алба", "Газар", "Хэлтэс", "Төв", "Салбар"];
  const unitBreakdown = unitBreakdownRows
    .map((r) => ({ label: r.typeName ?? "Тодорхойгүй", count: Number(r.c) }))
    .sort((a, b) => {
      const ai = UNIT_TYPE_ORDER.indexOf(a.label);
      const bi = UNIT_TYPE_ORDER.indexOf(b.label);
      if (ai === -1 && bi === -1) return a.label.localeCompare(b.label, "mn");
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });

  const POS_TYPE_ORDER = ["Удирдах", "Эрх бүхий", "Гүйцэтгэх", "Туслах", "Тодорхойгүй"];

  const posTypeLabel = (t: string | null) =>
    t ? (POSITION_TYPE_LABELS[t as keyof typeof POSITION_TYPE_LABELS] ?? t) : "Тодорхойгүй";

  const posBreakdown = posBreakdownRows
    .map((r) => ({ label: posTypeLabel(r.positionType), count: Number(r.c) }))
    .sort((a, b) => POS_TYPE_ORDER.indexOf(a.label) - POS_TYPE_ORDER.indexOf(b.label));

  const empByPosTypeBreakdown = empByPosTypeRows
    .map((r) => ({ label: posTypeLabel(r.positionType), count: Number(r.c) }))
    .filter((r) => r.count > 0)
    .sort((a, b) => POS_TYPE_ORDER.indexOf(a.label) - POS_TYPE_ORDER.indexOf(b.label));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Хяналтын самбар</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Байгууллагын ерөнхий дүр зураг
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard
          title="Идэвхтэй ажилтан"
          value={employeeCount}
          description="Нийт бүртгэлтэй идэвхтэй хэрэглэгч"
          icon={<Users className="h-5 w-5" />}
          highlight
          color="blue"
          breakdown={empByPosTypeBreakdown}
        />
        <MetricCard
          title="Нэгжийн тоо"
          value={unitCount}
          description="Идэвхтэй байгууллагын нэгжүүд"
          icon={<LayoutGrid className="h-5 w-5" />}
          highlight
          color="teal"
          breakdown={unitBreakdown}
        />
        <MetricCard
          title="Албан тушаал"
          value={positionCount}
          description="Нийт бүртгэлтэй албан тушаал"
          icon={<Briefcase className="h-5 w-5" />}
          highlight
          color="violet"
          breakdown={posBreakdown}
        />
      </div>
    </div>
  );
}
