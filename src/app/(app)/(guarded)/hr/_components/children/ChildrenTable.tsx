import Link from "next/link";
import { fmtAgeYMD } from "@/lib/utils/parse-register";
import { StatusBadge, DataCardField } from "@/components/shared";
import type { OrgChildRow } from "@/server/actions/employee-extra";
import { activeLeaveLabel } from "@/lib/hr/active-leave";

/** HR-008: the parent's current long leave under the position (same post may show the stand-in). */
function LeaveNote({ row }: { row: OrgChildRow }) {
  const leave = activeLeaveLabel(row.activeLeaveType, row.activeLeaveEnd);
  return leave ? <span className="mt-0.5 block text-[10px] text-warning-emphasis" title={leave.full}>{leave.short}</span> : null;
}

function GenderBadge({ gender }: { gender: string | null }) {
  if (!gender) return <span className="text-muted-foreground">—</span>;
  return (
    <StatusBadge
      variant={gender === "male" ? "blue" : "pink"}
      label={gender === "male" ? "Эрэгтэй" : "Эмэгтэй"}
    />
  );
}

interface Props {
  rows: OrgChildRow[];
  /** Link the parent's name to /hr/[id] (needs hr:read / hr:read:unit). */
  linkEmployees?: boolean;
}

export function ChildrenTable({ rows, linkEmployees = true }: Props) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      {/* Mobile: карт (<md) */}
      <div className="md:hidden divide-y divide-border">
        {rows.map(row => (
          <div key={row.childId} className="p-4">
            <p className="text-sm font-semibold text-foreground">{row.lastName} {row.firstName}</p>
            {row.birthDate && <p className="text-xs text-muted-foreground">{row.birthDate}</p>}
            <div className="mt-2 border-t border-border pt-1">
              <DataCardField label="Нэгж">{row.unitName ?? "—"}</DataCardField>
              <DataCardField label="Албан тушаал">
                {row.positionName ?? "—"}
                <LeaveNote row={row} />
              </DataCardField>
              <DataCardField label="Ажилтан">
                {linkEmployees && row.employeeUserId ? (
                  <Link href={`/hr/${row.employeeUserId}`} className="text-primary hover:underline">{row.employeeName}</Link>
                ) : row.employeeName}
              </DataCardField>
              <DataCardField label="Нас">{fmtAgeYMD(row.birthDate)}</DataCardField>
              <DataCardField label="Хүйс"><GenderBadge gender={row.gender} /></DataCardField>
            </div>
          </div>
        ))}
      </div>

      {/* Хүснэгт (md-с дээш) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Нэгж</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Албан тушаал</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Ажилтан</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Хүүхдийн нэр</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Нас</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Хүйс</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map(row => (
              <tr key={row.childId} className="hover:bg-muted/30 transition-colors">
                <td className="px-4 py-3 text-muted-foreground">{row.unitName ?? "—"}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  {row.positionName ?? "—"}
                  <LeaveNote row={row} />
                </td>
                <td className="px-4 py-3">
                  {linkEmployees && row.employeeUserId ? (
                    <Link
                      href={`/hr/${row.employeeUserId}`}
                      className="text-primary hover:underline"
                    >
                      {row.employeeName}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">{row.employeeName}</span>
                  )}
                </td>
                <td className="px-4 py-3 font-medium text-foreground">
                  {row.lastName} {row.firstName}
                  {row.birthDate && (
                    <div className="text-xs text-muted-foreground font-normal">{row.birthDate}</div>
                  )}
                </td>
                <td className="px-4 py-3 text-muted-foreground">{fmtAgeYMD(row.birthDate)}</td>
                <td className="px-4 py-3"><GenderBadge gender={row.gender} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
