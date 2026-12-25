import Link from "next/link";
import { Users, LayoutGrid, Briefcase, BookCheck, HardHat, Inbox } from "lucide-react";
import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import {
  users, orgUnits, positions, unitTypes,
  employeeProfiles,
  organizations, orgVision,
} from "@/db/schema";
import { POSITION_TYPE_LABELS } from "@/db/schema/employee-employment";
import { eq, and, count, sql } from "drizzle-orm";
import { getSessionOrgId, requireSession } from "@/lib/rbac";
import { getMyModules } from "@/lib/modules/state";
import { headcountWhere } from "@/server/queries/headcount";
import { PRIMARY_SUBTYPES_SQL_LIST } from "@/lib/hr/appointment-subtype";
import { MetricCard } from "./_components/MetricCard";
import { AttendanceCard } from "../attendance/_components/AttendanceCard";
import { logActionError } from "@/server/actions/types";
import { loadMyToday } from "@/lib/attendance/my";
import { toTodayCard } from "@/lib/attendance/rows";
import { countMyPending } from "@/lib/policies/core";
import { countMyPetitions } from "@/lib/petitions/core";
import { listMySafetyTasks } from "@/lib/safety/core";
import { RichTextContent } from "@/components/shared/RichTextContent";

export default async function DashboardPage() {
  const orgId = await getSessionOrgId();
  // RM-23: алсын хараа/эрхэм зорилго нь "org-values" модулийнх — унтраалттай бол hero нуугдана.
  const modules = await getMyModules();
  const valuesOn = modules.has("org-values");
  // MP-01: «Өнөөдрийн ирц» карт — зөвхөн ирцийн модуль асаалттай үед.
  const attendanceToday = modules.has("attendance")
    ? await requireSession().then((s) => loadMyToday(orgId, s.user.id)).then(toTodayCard).catch((err) => { logActionError("dashboardAttendanceCard", err); return null; })
    : null;

  // MP-18: танилцах журмын сануулга — модуль асаалттай, танилцаагүй журамтай үед л.
  const policiesToRead = modules.has("policies")
    ? await requireSession().then((s) => countMyPending({ orgId, userId: s.user.id })).catch((err) => { logActionError("dashboardPolicies", err); return null; })
    : null;

  // MP-19: надад хуваарилсан, хариу өгөөгүй өргөдөл
  const petitionsToAnswer = modules.has("petitions")
    ? await requireSession().then((s) => countMyPetitions({ orgId, userId: s.user.id })).catch((err) => { logActionError("dashboardPetitions", err); return null; })
    : null;

  // MP-22: надад өгсөн, хийгээгүй ХАБЭА-н арга хэмжээ
  const safetyTasks = modules.has("safety")
    ? await requireSession().then((s) => listMySafetyTasks({ orgId, userId: s.user.id })).catch((err) => { logActionError("dashboardSafety", err); return []; })
    : [];
  const safetyOverdue = safetyTasks.filter((t) => t.overdue).length;

  // DASH-002: ONE position type per person — primary unit position first, then the latest current
  // primary appointment (getEmployees()-тай нэгэн адил). Scalar subqueries, so a person with two
  // primary rows / appointments never lands in two groups.
  const personPosType = sql<string | null>`COALESCE(
    (SELECT p.position_type FROM user_org_units uou JOIN positions p ON p.id = uou.position_id
      WHERE uou.user_id = ${users.id} AND uou.is_primary
      ORDER BY uou.created_at, uou.id LIMIT 1),
    (SELECT p.position_type FROM employee_appointments ea JOIN positions p ON p.id = ea.position_id
      WHERE ea.employee_id = ${employeeProfiles.id} AND ea.is_current
        AND (ea.appointment_subtype IS NULL OR ea.appointment_subtype IN (${sql.raw(PRIMARY_SUBTYPES_SQL_LIST)}))
      ORDER BY ea.appointed_date DESC NULLS LAST, ea.id LIMIT 1)
  )`;
  const perPersonOf = (tx: OrgTx) => tx
    .select({ positionType: personPosType.as("position_type") })
    .from(users)
    .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .where(and(eq(users.organizationId, orgId), headcountWhere("total")))
    .as("per_person");

  const [empRow, unitRow, posRow, unitBreakdownRows, posBreakdownRows, empByPosTypeRows, orgRow, visionRow] = await Promise.all([
    // DASH-001 / Q-13: Нийт = is_active ∧ profile not archived (on_leave counts), profile required
    withOrg(orgId, (tx) => tx.select({ c: count() }).from(users)
      .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .where(and(eq(users.organizationId, orgId), headcountWhere("total")))),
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
    withOrg(orgId, (tx) => {
      const perPerson = perPersonOf(tx);
      return tx
        .select({ positionType: perPerson.positionType, c: count() })
        .from(perPerson)
        .groupBy(perPerson.positionType);
    }),
    db
      .select({ name: organizations.name, logoUrl: organizations.logoUrl, brandColor: organizations.brandColor })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1)
      .then((r) => r[0] ?? null),
    valuesOn
      ? db
          .select({ visionContent: orgVision.visionContent, missionContent: orgVision.missionContent })
          .from(orgVision)
          .where(eq(orgVision.organizationId, orgId))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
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

  // Hero section: render only when vision or mission has content
  const hasVision  = !!visionRow?.visionContent?.trim();
  const hasMission = !!visionRow?.missionContent?.trim();
  const showHero   = hasVision || hasMission;

  const orgInitial = orgRow?.name ? orgRow.name.charAt(0) : "О";

  return (
    <div className="space-y-6">
      {/* ── Page title ── */}
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Хяналтын самбар</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Байгууллагын ерөнхий дүр зураг
        </p>
      </div>

      {/* ── Vision / Mission Hero ── */}
      {showHero && (
        <div className="relative overflow-hidden rounded-2xl border border-accent/20 bg-gradient-to-br from-accent/10 via-accent/5 to-transparent">
          {/* Decorative background circles */}
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-accent/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-8 -left-8 h-40 w-40 rounded-full bg-accent/5 blur-2xl" />

          <div className="relative px-6 py-6 sm:px-8 sm:py-8">
            {/* Org brand header */}
            <div className="mb-5 flex items-center gap-3">
              {orgRow?.logoUrl ? (
                <img
                  src={orgRow.logoUrl}
                  alt={orgRow.name ?? "Лого"}
                  className="h-12 w-12 rounded-xl border border-border/50 object-contain shadow-sm bg-background"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground font-bold text-xl shadow-sm">
                  {orgInitial}
                </div>
              )}
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider leading-none mb-0.5">
                  Байгууллага
                </p>
                <h2 className="text-lg font-bold text-foreground leading-snug">
                  {orgRow?.name ?? ""}
                </h2>
              </div>
            </div>

            {/* Vision + Mission cards */}
            <div className="grid gap-4 sm:grid-cols-2">
              {hasVision && (
                <div className="rounded-xl bg-background/70 backdrop-blur border border-border/60 px-5 py-4 shadow-sm">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                      Алсын харааны агуулга
                    </span>
                  </div>
                  <RichTextContent
                    html={visionRow!.visionContent}
                    className="text-sm leading-relaxed [&_p]:mb-0"
                  />
                </div>
              )}
              {hasMission && (
                <div className="rounded-xl bg-background/70 backdrop-blur border border-border/60 px-5 py-4 shadow-sm">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                      Эрхэм зорилго
                    </span>
                  </div>
                  <RichTextContent
                    html={visionRow!.missionContent}
                    className="text-sm leading-relaxed [&_p]:mb-0"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {policiesToRead && policiesToRead.pending > 0 && (
        <Link href="/policies" data-testid="policies-to-read"
          className={`flex items-center gap-3 rounded-xl px-5 py-4 text-sm font-medium hover:underline ${policiesToRead.overdue > 0 ? "bg-danger-subtle text-danger-emphasis" : "bg-warning-subtle text-warning-emphasis"}`}>
          <BookCheck className="h-5 w-5 shrink-0" />
          Танилцах журам {policiesToRead.pending}{policiesToRead.overdue > 0 && `, хугацаа хэтэрсэн ${policiesToRead.overdue}`}
        </Link>
      )}

      {petitionsToAnswer && petitionsToAnswer.open > 0 && (
        <Link href="/petitions" data-testid="petitions-to-answer"
          className={`flex items-center gap-3 rounded-xl px-5 py-4 text-sm font-medium hover:underline ${petitionsToAnswer.overdue > 0 ? "bg-danger-subtle text-danger-emphasis" : "bg-warning-subtle text-warning-emphasis"}`}>
          <Inbox className="h-5 w-5 shrink-0" />
          Хариу өгөх өргөдөл {petitionsToAnswer.open}{petitionsToAnswer.overdue > 0 && `, хугацаа хэтэрсэн ${petitionsToAnswer.overdue}`}
        </Link>
      )}

      {safetyTasks.length > 0 && (
        <Link href="/safety?tab=tasks" data-testid="safety-to-do"
          className={`flex items-center gap-3 rounded-xl px-5 py-4 text-sm font-medium hover:underline ${safetyOverdue > 0 ? "bg-danger-subtle text-danger-emphasis" : "bg-warning-subtle text-warning-emphasis"}`}>
          <HardHat className="h-5 w-5 shrink-0" />
          Хийх залруулах арга хэмжээ (ХАБЭА) {safetyTasks.length}{safetyOverdue > 0 && `, хугацаа хэтэрсэн ${safetyOverdue}`}
        </Link>
      )}

      {attendanceToday && <AttendanceCard data={attendanceToday} />}

      {/* ── Metric cards ── */}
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
