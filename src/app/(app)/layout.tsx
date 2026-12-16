import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { eq, and, count } from "drizzle-orm";
import { AppShell } from "@/components/layout/app-shell";
import { PermissionsProvider } from "@/components/providers/permissions-provider";
import { getMyPermissions, getActiveSession } from "@/lib/rbac";
import { getMyModules } from "@/lib/modules/state";
import { MODULE_KEYS } from "@/lib/modules/registry";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { users, employeeChangeRequests } from "@/db/schema";
import { isManagementUser, getProfileStatus } from "@/lib/leave-guard";
import { checkComplianceGate, isComplianceExempt } from "@/lib/compliance-guard";
import { isQuizTakerOnly, isQuizTakerAllowedPath } from "@/lib/quiz-taker-guard";
import { hasNoAccess } from "@/lib/no-access-guard";
import { NoAccessScreen } from "@/components/shared/NoAccessScreen";
import { ModuleRouteGuard } from "@/components/shared/ModuleRouteGuard";
import { getOrgBrandingByUserId } from "@/lib/get-org-branding";
import { checkDueSoonNotifications, getOverdueTasks } from "@/server/jobs/tasks-due";
import { checkAutoFeedPosts } from "@/server/jobs/feed-auto";
import { checkBadgesDaily } from "@/server/jobs/badges-auto";
import { checkLeaveReturns } from "@/server/jobs/leave-auto";
import { checkDepartures } from "@/server/jobs/departures";
import { checkOrphanUploads } from "@/server/jobs/uploads-orphans";
import { resolveFeaturedTiers } from "@/lib/badges/featured";
import { getUnreadAnnouncementCount } from "@/server/actions/announcements";
import { getUnreadLetterCount } from "@/server/actions/letters";
import { getUnreadRequestCount } from "@/server/actions/service-requests";
import { getMyBriefing } from "@/server/actions/daily-briefing";
import { OverdueModal } from "@/components/shared/OverdueModal";
import { DailyBriefingModal } from "@/components/shared/DailyBriefingModal";
import { ChatProvider } from "@/components/chat/ChatProvider";
import { GlobalChatUI } from "@/components/chat/GlobalChatUI";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const hdrs = await headers();
  const session = await getActiveSession(hdrs, { allowPendingPasswordChange: true });

  // Force password change check + fetch organizationId in one query
  if (session?.user) {
    const [[userRow], profileStatus] = await Promise.all([
      db
        .select({
          mustChangePassword: users.mustChangePassword,
          organizationId: users.organizationId,
          avatarUrl: users.avatarUrl,
        })
        .from(users)
        .where(eq(users.id, session.user.id))
        .limit(1),
      getProfileStatus(session.user.id),
    ]);

    if (userRow?.mustChangePassword) {
      redirect("/change-password");
    }

    // Fetch permissions, branding, overdue tasks, and send due-soon notifications in parallel
    const orgId = userRow?.organizationId ?? "";
    const [permissions, branding, overdueTasks, , , , , , unreadAnnouncementCount, briefingData, unreadLetterCount, unreadRequestCount, enabledModules] = await Promise.all([
      getMyPermissions(),
      getOrgBrandingByUserId(session.user.id),
      orgId ? getOverdueTasks(session.user.id, orgId) : Promise.resolve([]),
      orgId ? checkDueSoonNotifications(session.user.id, orgId) : Promise.resolve(),
      orgId ? checkAutoFeedPosts(session.user.id, orgId) : Promise.resolve(),
      Promise.resolve(), // BADGE-003: badges run after the response (after() below), not in the render path
      orgId ? checkLeaveReturns(session.user.id, orgId) : Promise.resolve(),
      orgId ? checkDepartures(session.user.id, orgId) : Promise.resolve(),
      getUnreadAnnouncementCount(),
      getMyBriefing().catch(() => null),
      getUnreadLetterCount(),
      getUnreadRequestCount(),
      getMyModules(), // RM-23: org module switches (permissions above are already stripped)
    ]);

    if (orgId) after(() => checkBadgesDaily(session.user.id, orgId));
    if (orgId) after(() => checkOrphanUploads(session.user.id, orgId)); // D-46: daily, after the response

    // Header аватарын featured tier (db:push хийгдээгүй/алдаа ч гэсэн header эвдрэхгүй)
    const headerTier = orgId
      ? await resolveFeaturedTiers(orgId, [session.user.id])
          .then((m) => m.get(session.user.id))
          .catch(() => undefined)
      : undefined;

    // ── 🔴 Эрхгүй хэрэглэгч — ТӨВ ЦЭГ, БҮХ GATE-ЭЭС ӨМНӨ ──
    // session байгаа ч ямар ч дүр эрх ОГТ оноогоогүй бол sidebar/route бүгдийг
    // далдалж, ганц "Админтай холбогдоно уу" мессеж харуулна. Энэ шалгалт
    // quiz-taker / compliance gate-ээс ӨМНӨ ажиллана — эрхгүй хэрэглэгч тэдгээр
    // логикт орох шаардлагагүй (эрх байхгүй тул). Эрэмбэ: session → hasNoAccess
    // (шууд зогсоо) → quiz-taker → compliance → бусад. Логик: src/lib/no-access-guard.ts.
    if (hasNoAccess(permissions)) {
      return <NoAccessScreen />;
    }

    const restrictedMode =
      profileStatus === "on_leave" && !isManagementUser(permissions);

    // Тест өгөгч (зөвхөн quiz:take) — sidebar-ыг зөвхөн "Миний тест" болгож хумина,
    // хувийн модалуудыг (хугацаа хэтэрсэн, өдрийн товч) далдална.
    const quizTakerMode = isQuizTakerOnly(permissions);

    // ── 🔴 Тест өгөгч хандалтын хаалт — ГАДНА ТАЛЫН ТӨВ ЦЭГ ──
    // (app)/layout нь БҮХ апп хуудсыг (guarded модулиуд + (guarded)-аас гадуурх /my-profile)
    // хамардаг тул хамгийн гадна давхаргын enforcement энд байна. quiz:take-only хэрэглэгчийг
    // allowlist-ээс гадуур бол /quiz руу чиглүүлнэ (/my-profile-ыг ч УХАМСАРТАЙгаар шалгаж
    // зөвшөөрнө — isQuizTakerAllowedPath). (guarded)/layout-д мөн ижил шалгалт давхар байгаа —
    // defense in depth, ижил allowlist функц (src/lib/quiz-taker-guard.ts) → зөрж салахгүй.
    const pathname = hdrs.get("x-pathname") ?? "";
    if (quizTakerMode && !isQuizTakerAllowedPath(pathname)) {
      redirect("/quiz");
    }

    // Compliance (заавал тест) хаалт — sidebar-ыг зөвхөн /quiz болгож хумина.
    // Удирдлага (super-admin / quiz:manage / org-admin) хэзээ ч хаагдахгүй — guarded
    // layout-тай ИЖИЛ isComplianceExempt логик. checkComplianceGate нь React-cached тул
    // (guarded)/layout-ийн дуудалттай нэг query болно.
    const complianceLocked =
      // RM-23: quiz унтарсан бол заавал тестийн хаалт ч байхгүй ((guarded)/layout-тай ижил).
      enabledModules.has("quiz") && !isComplianceExempt(permissions) && !!orgId
        ? !!(await checkComplianceGate(session.user.id, orgId))
        : false;

    // Pending change-request count — only for HR users (avoids the query for everyone)
    let hrPendingCount = 0;
    const isHr = permissions.includes("*") || permissions.includes("hr:write");
    if (isHr && userRow?.organizationId) {
      const hrOrgId = userRow.organizationId;
      const [countRow] = await withOrg(hrOrgId, (tx) => tx
        .select({ value: count() })
        .from(employeeChangeRequests)
        .where(
          and(
            eq(employeeChangeRequests.organizationId, hrOrgId),
            eq(employeeChangeRequests.status, "pending"),
          )
        ));
      hrPendingCount = countRow?.value ?? 0;
    }

    return (
      <PermissionsProvider permissions={permissions} modules={[...enabledModules]}>
        <ModuleRouteGuard />
        <ChatProvider currentUserId={session.user.id}>
          {/* Outer wrapper carries brand CSS vars so ALL children (incl. fixed-position chat widgets) inherit them;
              globals.css maps them to --primary/--ring per mode ([data-brand]). */}
          <div
            data-brand={branding?.brand ? "" : undefined}
            style={
              branding?.brand
                ? ({
                    "--brand-light": branding.brand.light.color,
                    "--brand-light-foreground": branding.brand.light.foreground,
                    "--brand-dark": branding.brand.dark.color,
                    "--brand-dark-foreground": branding.brand.dark.foreground,
                  } as React.CSSProperties)
                : undefined
            }
          >
            <AppShell
              orgName={branding?.name ?? null}
              orgLogoUrl={branding?.logoUrl ?? null}
              hrPendingCount={hrPendingCount}
              unreadAnnouncementCount={unreadAnnouncementCount ?? 0}
              unreadLetterCount={unreadLetterCount}
              unreadRequestCount={unreadRequestCount}
              restrictedMode={restrictedMode}
              complianceLocked={complianceLocked}
              quizTakerMode={quizTakerMode}
              photoUrl={userRow?.avatarUrl ?? null}
              userId={session.user.id}
              userName={session.user.name ?? null}
              tierColor={headerTier?.color ?? null}
              tierIcon={headerTier?.icon ?? null}
            >
              {children}
            </AppShell>
            <GlobalChatUI />
            {!quizTakerMode && <OverdueModal overdueTasks={overdueTasks} />}
            {briefingData && !quizTakerMode && (
              <DailyBriefingModal
                data={briefingData}
                orgName={branding?.name ?? null}
                orgLogoUrl={branding?.logoUrl ?? null}
              />
            )}
          </div>
        </ChatProvider>
      </PermissionsProvider>
    );
  }

  // No session — render shell layout for non-guarded (app)/ pages
  // (e.g. /my-profile, /change-password, /forbidden).
  // Pages under (guarded)/ redirect to /login via (guarded)/layout.tsx before reaching here.
  const permissions: string[] = [];

  return (
    <PermissionsProvider permissions={permissions} modules={[...MODULE_KEYS]}>
      <AppShell orgName={null} orgLogoUrl={null}>
        {children}
      </AppShell>
    </PermissionsProvider>
  );
}
