import { Suspense } from "react";
import Link from "next/link";
import { Calendar, Hash, Users, ClipboardList } from "lucide-react";
import { PageHeader, EmptyState, DataCardField } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { requireSession, getMyPermissions, guard } from "@/lib/rbac";
import { canAny, resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { getMeetings, getMeetingDashboard } from "@/server/actions/meetings";
import { formatDate } from "@/lib/utils/format";
import { scoreTextClass } from "@/lib/utils/grade";
import { ubParts } from "@/lib/utils/tz";
import { NewMeetingDialog } from "../_components/NewMeetingDialog";
import { MeetingDashFilters } from "../_components/dashboard/MeetingDashFilters";
import { MeetingMetricCards } from "../_components/dashboard/MeetingMetricCards";
import { StatusPieChart } from "../_components/dashboard/StatusPieChart";
import { ScoreDistChart } from "../_components/dashboard/ScoreDistChart";
import { MonthlyTrendChart } from "../_components/dashboard/MonthlyTrendChart";
import { TopPerformersTable } from "../_components/dashboard/TopPerformersTable";
import { MeetingDashboardSkeleton } from "../_components/dashboard/MeetingDashboardSkeleton";

function AvgScoreBadge({ score }: { score: number }) {
  const cls = scoreTextClass(score); // Q-03
  return <span className={`text-xs font-semibold ${cls}`}>{score}%</span>;
}

type Tab = "list" | "report";

interface PageProps {
  searchParams: Promise<{ tab?: string; startDate?: string; endDate?: string; unitId?: string }>;
}

/** PC-13: «Хурлын үүрэг» + «Тайлан» (old /meetings/dashboard → ?tab=report); PC-14 «Шинэ хурал» dialog. */
export default async function MeetingsPage({ searchParams }: PageProps) {
  await requireSession();
  const [perms, params] = await Promise.all([getMyPermissions(), searchParams]);
  const canManage = canAny(perms, ["meeting:manage"]);
  const tabs: TabDef<Tab>[] = [
    { key: "list", label: "Хурлын үүрэг" },
    { key: "report", label: "Тайлан", visible: canAny(perms, ["meeting:manage", "meeting:evaluate"]) },
  ];
  const tab = resolveTab(params.tab, tabs, "list") ?? "list";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хурлын үүрэг"
        description={tab === "report" ? "Хурал, үүрэг, биелэлт, үнэлгээний нэгдсэн дашбоард." : "Хурал болон хурлын үүргүүдийн жагсаалт"}
        actions={canManage && tab === "list" ? <NewMeetingDialog /> : null}
      />
      <TabNav tabs={tabs} active={tab} pathname="/meetings" label="Хурлын хэсгүүд" />
      {tab === "report" ? (
        <Suspense fallback={<MeetingDashboardSkeleton />}>
          <MeetingReport params={params} />
        </Suspense>
      ) : (
        <MeetingList canManage={canManage} />
      )}
    </div>
  );
}

async function MeetingList({ canManage }: { canManage: boolean }) {
  const result = await getMeetings();
  const meetingList = result.ok ? result.data : [];

  if (meetingList.length === 0) {
    return (
      <EmptyState
        title="Хурал байхгүй"
        description={
          canManage
            ? "Шинэ хурал үүсгэж үүрэг хуваарилна уу."
            : "Танд хуваарилагдсан хурлын үүрэг байхгүй байна."
        }
      />
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      {/* Mobile: карт (<md) */}
      <div className="md:hidden divide-y divide-border">
        {meetingList.map((m) => (
          <div key={m.id} className="p-4">
            <Link
              href={`/meetings/${m.id}`}
              className="line-clamp-2 text-sm font-semibold text-foreground transition-colors hover:text-primary"
            >
              {m.title}
            </Link>
            <div className="mt-2 border-t border-border pt-1">
              <DataCardField label="Огноо">{formatDate(m.meetingDate)}</DataCardField>
              <DataCardField label="Дугаар">{m.meetingNo || "—"}</DataCardField>
              <DataCardField label="Үүрэг">{m.assignmentCount}</DataCardField>
              <DataCardField label="Хариуцагч">{m.targetCount}</DataCardField>
              <DataCardField label="Дундаж үнэлгээ">
                {m.avgScore !== null ? <AvgScoreBadge score={m.avgScore} /> : "—"}
                <span className="ml-1.5 text-xs text-muted-foreground">({m.evaluatedCount}/{m.targetCount} үнэлэгдсэн)</span>
              </DataCardField>
            </div>
          </div>
        ))}
      </div>

      {/* Хүснэгт (md-с дээш) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="px-4 py-3 text-left font-semibold text-muted-foreground">Хурлын нэр</th>
              <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden sm:table-cell">Огноо</th>
              <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden md:table-cell">Дугаар</th>
              <th className="px-4 py-3 text-center font-semibold text-muted-foreground hidden lg:table-cell">Үүрэг</th>
              <th className="px-4 py-3 text-center font-semibold text-muted-foreground hidden lg:table-cell">Хариуцагч</th>
              <th className="px-4 py-3 text-center font-semibold text-muted-foreground hidden xl:table-cell">Дундаж үнэлгээ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {meetingList.map((m) => (
              <tr key={m.id} className="hover:bg-muted/30 transition-colors">
                <td className="px-4 py-3">
                  <Link
                    href={`/meetings/${m.id}`}
                    className="font-medium text-foreground hover:text-primary transition-colors line-clamp-2"
                  >
                    {m.title}
                  </Link>
                </td>
                <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell whitespace-nowrap">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 shrink-0" />
                    {formatDate(m.meetingDate)}
                  </span>
                </td>
                <td className="px-4 py-3 text-muted-foreground hidden md:table-cell">
                  {m.meetingNo ? (
                    <span className="flex items-center gap-1.5">
                      <Hash className="h-3.5 w-3.5 shrink-0" />
                      {m.meetingNo}
                    </span>
                  ) : (
                    <span className="text-muted-foreground/40">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-center hidden lg:table-cell">
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    <ClipboardList className="h-3.5 w-3.5" />
                    {m.assignmentCount}
                  </span>
                </td>
                <td className="px-4 py-3 text-center hidden lg:table-cell">
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    <Users className="h-3.5 w-3.5" />
                    {m.targetCount}
                  </span>
                </td>
                <td className="px-4 py-3 text-center hidden xl:table-cell">
                  {m.avgScore !== null ? (
                    <span title="Зөвхөн үнэлэгдсэн хариуцагчдын дундаж">
                      <AvgScoreBadge score={m.avgScore} />
                      <span className="ml-1 text-xs text-muted-foreground">({m.evaluatedCount}/{m.targetCount})</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground/40 text-xs">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function pad(n: number) {
  return n.toString().padStart(2, "0");
}

function defaultRange() {
  const { year: y, month } = ubParts(new Date());
  const m = pad(month);
  const lastDay = new Date(Date.UTC(y, month, 0)).getUTCDate();
  return { startDate: `${y}-${m}-01`, endDate: `${y}-${m}-${pad(lastDay)}` };
}

async function MeetingReport({ params }: { params: { startDate?: string; endDate?: string; unitId?: string } }) {
  const def = defaultRange();
  const filters = {
    startDate: params.startDate ?? def.startDate,
    endDate:   params.endDate   ?? def.endDate,
    unitId:    params.unitId,
  };
  const data = await guard(getMeetingDashboard(filters));

  return (
    <div className="space-y-6">
      <MeetingDashFilters units={data.units} filters={filters} />

      <MeetingMetricCards summary={data.summary} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-foreground">Төлөвөөр задаргаа</h3>
          <StatusPieChart data={data.statusBreakdown} />
        </div>
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-foreground">Үнэлгээний тархалт</h3>
          <ScoreDistChart data={data.scoreDistribution} />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Сараар явц</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          Хурлын тоо (баар) ба дундаж оноо (шугам, баруун тэнхлэг)
        </p>
        <MonthlyTrendChart data={data.monthlyTrend} />
      </div>

      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Хариуцагчийн гүйцэтгэл</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          Дундаж оноо: зөвхөн үнэлэгдсэн үүргүүдийн дундаж. Дор хаяж {data.topPerformersMinEvaluated} үнэлэгдсэн үүрэгтэй хүн л жагсаалтад орно.
        </p>
        <TopPerformersTable performers={data.topPerformers} />
      </div>
    </div>
  );
}
