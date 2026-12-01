"use client";

import type { EmployeeRow } from "@/server/actions/daily-briefing";
import { cn } from "@/lib/utils";

interface Props {
  employees: EmployeeRow[];
  dates:     string[];
}

function fmtShort(d: string): string {
  const [, m, day] = d.split("-");
  return `${parseInt(m)}/${parseInt(day)}`;
}

function fmtFull(d: string): string {
  const [y, m, day] = d.split("-");
  return `${y}/${m}/${day}`;
}

export function EmployeeMatrixTable({ employees, dates }: Props) {
  if (employees.length === 0) {
    return (
      <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
        Ажилтан олдсонгүй.
      </div>
    );
  }

  return (
    <>
    <p className="mb-2 text-[11px] text-muted-foreground md:hidden">← Хүснэгтийг хажуу тийш гүйлгэнэ үү</p>
    <div className="overflow-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label="Ажилтны танилцуулгын хүснэгт">
      <table className="min-w-max text-xs border-collapse">
        <thead>
          <tr className="border-b border-border bg-muted/40">
            {/* Sticky col 1: name */}
            <th
              scope="col"
              className="sticky left-0 z-20 bg-muted px-3 py-2.5 text-left text-xs font-semibold text-foreground w-40 min-w-40"
            >
              Ажилтан
            </th>
            {/* Sticky col 2: unit */}
            <th
              scope="col"
              className="sticky left-40 z-20 bg-muted px-3 py-2.5 text-left text-xs font-semibold text-foreground w-32 min-w-32 border-r border-border"
            >
              Нэгж
            </th>
            {/* Date columns */}
            {dates.map((d) => (
              <th
                key={d}
                scope="col"
                title={fmtFull(d)}
                className="px-1 py-2.5 text-center text-[10px] font-medium text-muted-foreground min-w-9 w-9"
              >
                {fmtShort(d)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {employees.map((emp, i) => {
            const ackedSet = new Set(emp.ackedDates);
            const rowBg    = i % 2 === 0 ? "bg-background" : "bg-muted/15";

            return (
              <tr
                key={emp.userId}
                className={cn(
                  "border-b border-border last:border-0 hover:bg-primary/5 transition-colors",
                  rowBg
                )}
              >
                <td className="sticky left-0 z-10 bg-background px-3 py-2 font-medium text-foreground truncate max-w-40">
                  {emp.name}
                </td>
                <td className="sticky left-40 z-10 bg-background px-3 py-2 text-muted-foreground truncate max-w-32 border-r border-border">
                  {emp.unitName ?? "—"}
                </td>
                {dates.map((d) => {
                  const acked = ackedSet.has(d);
                  return (
                    <td key={d} className="px-1 py-2 text-center">
                      {acked ? (
                        <span className="inline-flex items-center justify-center h-5 w-5 rounded bg-success-subtle text-success-emphasis font-semibold leading-none">
                          ✓
                        </span>
                      ) : (
                        <span className="inline-block h-5 w-5" />
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}
