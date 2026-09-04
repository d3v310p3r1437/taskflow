import { Accessibility } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/shared/StatusBadge";
import type { HrDashboardData } from "@/server/actions/hr-dashboard";

function formatDate(d: string | null) {
  if (!d) return null;
  const [y, m, day] = d.split("-");
  return `${y}.${m}.${day}`;
}

type Props = Pick<HrDashboardData, "disabilityActiveCount" | "disabilityList">;

export function DisabilityBreakdownCard({ disabilityActiveCount, disabilityList }: Props) {
  // 🔴 0 бол карт бүхэлдээ нуугдана (DOM-д ороохгүй).
  if (disabilityActiveCount === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm">
      {/* ── Гарчиг + стат ── */}
      <div className="flex items-center gap-3 border-b border-border px-6 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-500/10">
          <Accessibility className="h-4.5 w-4.5 text-teal-600" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-foreground">
            Хөдөлмөрийн чадвар алдсан хувь хэмжээ тогтоолгосон ажилтнууд
          </h3>
          <p className="text-xs text-muted-foreground">Энэ онд идэвхтэй бүртгэлтэй ажилтнууд</p>
        </div>
        <span className="shrink-0 rounded-full bg-teal-500/10 px-2.5 py-0.5 text-sm font-bold tabular-nums text-teal-600">
          {disabilityActiveCount}
        </span>
      </div>

      {/* ── Жагсаалт ── */}
      <div className="overflow-x-auto p-6">
        <table className="w-full min-w-[440px] text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="sticky left-0 z-10 bg-card pb-2 pr-4 text-left text-xs font-medium text-muted-foreground">Ажилтан</th>
              <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Нэгж</th>
              <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Хувь</th>
              <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Дуусах</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {disabilityList.map((row) => {
              const end = formatDate(row.endDate);
              return (
                <tr key={row.userId} className="hover:bg-muted/40 transition-colors">
                  <td className="sticky left-0 z-10 bg-card py-2.5 pr-4">
                    <Link
                      href={`/hr/${row.userId}`}
                      className="font-medium text-foreground hover:text-primary transition-colors"
                    >
                      {row.lastName} {row.firstName}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-4 text-muted-foreground">{row.unitName ?? "—"}</td>
                  <td className="py-2.5 pr-4">
                    {row.percentage != null
                      ? <StatusBadge variant="info" label={`${row.percentage}%`} />
                      : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="py-2.5 text-muted-foreground tabular-nums">
                    {end ?? <span className="italic">Тодорхойгүй хугацаагаар</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
