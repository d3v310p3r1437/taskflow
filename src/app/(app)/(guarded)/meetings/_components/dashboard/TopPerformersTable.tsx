import type { MeetingDashboardData } from "@/server/actions/meetings";
import { cn } from "@/lib/utils";
import { DataCardField } from "@/components/shared";
import { scoreGrade, scoreTextClass } from "@/lib/utils/grade";

interface Props {
  performers: MeetingDashboardData["topPerformers"];
}

function gradeInfo(score: number | null): { label: string; color: string } {
  if (score === null) return { label: "—", color: "text-muted-foreground" };
  const g = scoreGrade(score); // Q-03
  return { label: g.grade, color: g.text };
}

function scoreColor(score: number | null): string {
  return scoreTextClass(score);
}

export function TopPerformersTable({ performers }: Props) {
  if (performers.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">Шалгуур хангасан хариуцагч байхгүй.</p>
    );
  }

  return (
    <>
    {/* Mobile: карт (<md) */}
    <div className="md:hidden divide-y divide-border">
      {performers.map((p, i) => {
        const g = gradeInfo(p.avgScore);
        return (
          <div key={p.userId} className="py-3">
            <p className="text-sm font-semibold text-foreground">
              <span className="text-muted-foreground">{i + 1}.</span> {p.name}
            </p>
            <div className="mt-1 border-t border-border pt-1">
              <DataCardField label="Үнэлэгдсэн / нийт">{p.evaluatedCount} / {p.targetCount}</DataCardField>
              <DataCardField label="Дундаж оноо">
                <span className={cn("font-semibold", scoreColor(p.avgScore))}>
                  {p.avgScore !== null ? p.avgScore : "—"}
                </span>
              </DataCardField>
              <DataCardField label="Зэрэг">
                <span className={cn("font-bold", g.color)}>{g.label}</span>
              </DataCardField>
            </div>
          </div>
        );
      })}
    </div>

    {/* Хүснэгт (md-с дээш) */}
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left">
            <th className="pb-2 pr-3 text-xs font-medium text-muted-foreground w-8">#</th>
            <th className="pb-2 pr-3 text-xs font-medium text-muted-foreground">Нэр</th>
            <th className="pb-2 pr-3 text-xs font-medium text-muted-foreground text-right">Үнэлэгдсэн / нийт</th>
            <th className="pb-2 pr-3 text-xs font-medium text-muted-foreground text-right">Дундаж оноо</th>
            <th className="pb-2 text-xs font-medium text-muted-foreground text-center">Зэрэг</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {performers.map((p, i) => {
            const g = gradeInfo(p.avgScore);
            return (
              <tr key={p.userId} className="hover:bg-muted/50 transition-colors">
                <td className="py-2.5 pr-3 text-xs text-muted-foreground">{i + 1}</td>
                <td className="py-2.5 pr-3 font-medium text-foreground">{p.name}</td>
                <td className="py-2.5 pr-3 text-right text-foreground">{p.evaluatedCount} / {p.targetCount}</td>
                <td className={cn("py-2.5 pr-3 text-right font-semibold", scoreColor(p.avgScore))}>
                  {p.avgScore !== null ? p.avgScore : "—"}
                </td>
                <td className={cn("py-2.5 text-center font-bold text-base", g.color)}>
                  {g.label}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}
