import Link from "next/link";
import { fmtAgeYMD } from "@/lib/utils/parse-register";
import type { OrgChildRow } from "@/server/actions/employee-extra";

function GenderBadge({ gender }: { gender: string | null }) {
  if (!gender) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
      gender === "male"
        ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"
        : "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400"
    }`}>
      {gender === "male" ? "Эрэгтэй" : "Эмэгтэй"}
    </span>
  );
}

interface Props {
  rows: OrgChildRow[];
}

export function ChildrenTable({ rows }: Props) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Хүүхдийн нэр</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Нас</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Хүйс</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Ажилтан</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Нэгж</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map(row => (
              <tr key={row.childId} className="hover:bg-muted/30 transition-colors">
                <td className="px-4 py-3 font-medium text-foreground">
                  {row.lastName} {row.firstName}
                  {row.birthDate && (
                    <div className="text-xs text-muted-foreground font-normal">{row.birthDate}</div>
                  )}
                </td>
                <td className="px-4 py-3 text-muted-foreground">{fmtAgeYMD(row.birthDate)}</td>
                <td className="px-4 py-3"><GenderBadge gender={row.gender} /></td>
                <td className="px-4 py-3">
                  {row.employeeUserId ? (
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
                <td className="px-4 py-3 text-muted-foreground">{row.unitName ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
