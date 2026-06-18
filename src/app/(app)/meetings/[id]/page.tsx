import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { Calendar, Hash, FileText, ClipboardList, CalendarClock, User } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, getMyPermissions } from "@/lib/rbac";
import {
  getMeetingById,
  getOrgPositions,
  getOrgActiveUsers,
} from "@/server/actions/meetings";
import {
  MEETING_ASSIGNMENT_TARGET_STATUS_LABELS,
  type MeetingAssignmentTargetStatus,
} from "@/db/schema/meetings";
import { AddAssignmentDialog } from "./_components/AddAssignmentDialog";
import { EditMeetingDialog } from "./_components/EditMeetingDialog";
import { EditAssignmentDialog } from "./_components/EditAssignmentDialog";

function formatDate(dateStr: string): string {
  return new Intl.DateTimeFormat("mn-MN", {
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(dateStr));
}

function isDueSoon(dateStr: string): boolean {
  const diff = new Date(dateStr).getTime() - Date.now();
  return diff > 0 && diff < 2 * 24 * 60 * 60 * 1000;
}

function isOverdue(dateStr: string): boolean {
  return new Date(dateStr).getTime() < Date.now();
}

const STATUS_CLASSES: Record<MeetingAssignmentTargetStatus, string> = {
  assigned:  "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  submitted: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  approved:  "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400",
  evaluated: "bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400",
};

export default async function MeetingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSession();
  const { id } = await params;
  const perms = await getMyPermissions();
  const canManage = perms.includes("*") || perms.includes("meeting:manage");

  const result = await getMeetingById(id);

  if (!result.ok) {
    if (result.error === "FORBIDDEN") redirect("/forbidden");
    notFound();
  }

  const meeting = result.data;

  // Fetch selects for add-assignment dialog (only for managers)
  const [positions, orgUsers] = canManage
    ? await Promise.all([getOrgPositions(), getOrgActiveUsers()])
    : [[], []];

  return (
    <div className="space-y-6">
      <PageHeader
        title={meeting.title}
        breadcrumbs={[
          { label: "Хурлын үүрэг", href: "/meetings" },
          { label: meeting.title },
        ]}
        actions={
          canManage ? (
            <EditMeetingDialog meeting={meeting} />
          ) : null
        }
      />

      {/* Meeting info card */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-4">
          Хурлын мэдээлэл
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Calendar className="h-4 w-4 shrink-0" />
            <span>
              Огноо:{" "}
              <span className="text-foreground font-medium">
                {formatDate(meeting.meetingDate)}
              </span>
            </span>
          </div>
          {meeting.meetingNo && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Hash className="h-4 w-4 shrink-0" />
              <span>
                Дугаар:{" "}
                <span className="text-foreground font-medium">{meeting.meetingNo}</span>
              </span>
            </div>
          )}
        </div>
        {meeting.note && (
          <p className="mt-4 text-sm text-foreground/80 whitespace-pre-wrap leading-relaxed border-t border-border pt-4">
            {meeting.note}
          </p>
        )}
      </div>

      {/* Assignments section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-muted-foreground" />
            Хурлын үүргүүд
            <span className="text-xs text-muted-foreground font-normal">
              ({meeting.assignments.length})
            </span>
          </h2>
          {canManage && (
            <AddAssignmentDialog
              meetingId={meeting.id}
              positions={positions}
              users={orgUsers}
            />
          )}
        </div>

        {meeting.assignments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 py-10 text-center">
            <ClipboardList className="mx-auto h-8 w-8 text-muted-foreground/40 mb-2" />
            <p className="text-sm text-muted-foreground">Үүрэг байхгүй байна.</p>
            {canManage && (
              <p className="text-xs text-muted-foreground mt-1">
                "Үүрэг нэмэх" дарж хурлын үүрэг хуваарилна уу.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {meeting.assignments.map((a, idx) => (
              <div
                key={a.id}
                className="rounded-xl border border-border bg-card shadow-sm overflow-hidden"
              >
                {/* Assignment header */}
                <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-border bg-muted/20">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground whitespace-pre-wrap leading-relaxed">
                        {a.content}
                      </p>
                      {a.dueDate && (
                        <span
                          className={`mt-1 inline-flex items-center gap-1 text-xs ${
                            isOverdue(a.dueDate)
                              ? "text-red-600 dark:text-red-400 font-semibold"
                              : isDueSoon(a.dueDate)
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-muted-foreground"
                          }`}
                        >
                          <CalendarClock className="h-3.5 w-3.5" />
                          {formatDate(a.dueDate)}
                          {isOverdue(a.dueDate) && " — хугацаа хэтэрсэн"}
                        </span>
                      )}
                    </div>
                  </div>
                  {canManage && <EditAssignmentDialog assignment={a} />}
                </div>

                {/* Targets */}
                <div className="px-5 py-3">
                  {a.targets.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Хариуцагч байхгүй.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {a.targets.map((t) => {
                        const statusLabel =
                          MEETING_ASSIGNMENT_TARGET_STATUS_LABELS[
                            t.status as MeetingAssignmentTargetStatus
                          ] ?? t.status;
                        const statusClass =
                          STATUS_CLASSES[t.status as MeetingAssignmentTargetStatus] ??
                          "bg-muted text-muted-foreground";

                        return (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-3 text-sm"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <User className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span className="text-foreground">
                                {t.assigneeLastName} {t.assigneeFirstName}
                              </span>
                              {t.sourceType === "position" && (
                                <span className="text-[10px] text-muted-foreground/60">
                                  (тушаалаар)
                                </span>
                              )}
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${statusClass}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Back link */}
      <div className="pt-2">
        <Link
          href="/meetings"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          ← Хурлын жагсаалт руу буцах
        </Link>
      </div>
    </div>
  );
}
