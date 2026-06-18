import Link from "next/link";
import { Plus, Calendar, Hash, Users, ClipboardList } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/shared";
import { requireSession, getMyPermissions } from "@/lib/rbac";
import { getMeetings } from "@/server/actions/meetings";

function formatDate(dateStr: string): string {
  return new Intl.DateTimeFormat("mn-MN", {
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(dateStr));
}

export default async function MeetingsPage() {
  await requireSession();
  const perms = await getMyPermissions();
  const canManage = perms.includes("*") || perms.includes("meeting:manage");

  const result = await getMeetings();
  const meetingList = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хурлын үүрэг"
        description="Хурал болон хурлын үүргүүдийн жагсаалт"
        actions={
          canManage ? (
            <Link
              href="/meetings/new"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Шинэ хурал
            </Link>
          ) : null
        }
      />

      {meetingList.length === 0 ? (
        <EmptyState
          title="Хурал байхгүй"
          description={
            canManage
              ? "Шинэ хурал үүсгэж үүрэг хуваарилна уу."
              : "Танд хуваарилагдсан хурлын үүрэг байхгүй байна."
          }
        />
      ) : (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground">
                  Хурлын нэр
                </th>
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden sm:table-cell">
                  Огноо
                </th>
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden md:table-cell">
                  Дугаар
                </th>
                <th className="px-4 py-3 text-center font-semibold text-muted-foreground hidden lg:table-cell">
                  Үүрэг
                </th>
                <th className="px-4 py-3 text-center font-semibold text-muted-foreground hidden lg:table-cell">
                  Хариуцагч
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {meetingList.map((m) => (
                <tr
                  key={m.id}
                  className="hover:bg-muted/30 transition-colors"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/meetings/${m.id}`}
                      className="font-medium text-foreground hover:text-primary transition-colors line-clamp-2"
                    >
                      {m.title}
                    </Link>
                    {/* Mobile: show date below title */}
                    <div className="flex items-center gap-3 mt-1 sm:hidden text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {formatDate(m.meetingDate)}
                      </span>
                      {m.meetingNo && (
                        <span className="flex items-center gap-1">
                          <Hash className="h-3 w-3" />
                          {m.meetingNo}
                        </span>
                      )}
                    </div>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
