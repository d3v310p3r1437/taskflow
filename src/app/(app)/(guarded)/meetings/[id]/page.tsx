import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { Calendar, Hash, ClipboardList, CalendarClock } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, getMyPermissions } from "@/lib/rbac";
import {
  getMeetingById,
  getOrgPositions,
  getOrgActiveUsers,
  type AssignmentTarget,
} from "@/server/actions/meetings";
import { formatDate } from "@/lib/utils/format";
import { isPastDue, ubEndOfDay } from "@/lib/utils/tz";
import { scoreTextClass } from "@/lib/utils/grade";
import { calcAssignmentScore } from "@/lib/utils/meeting-utils";
import { AddAssignmentDialog } from "./_components/AddAssignmentDialog";
import { AddTargetsDialog } from "./_components/AddTargetsDialog";
import { EditMeetingDialog } from "./_components/EditMeetingDialog";
import { EditAssignmentDialog } from "./_components/EditAssignmentDialog";
import { DeleteMeetingButton } from "./_components/DeleteMeetingButton";
import { DeleteAssignmentButton } from "./_components/DeleteAssignmentButton";
import { TargetRow } from "./_components/TargetRow";

// Q-51: a due date runs to 23:59:59 UB of that day.
function isDueSoon(dateStr: string): boolean {
  const diff = ubEndOfDay(dateStr).getTime() - Date.now();
  return diff > 0 && diff < 2 * 24 * 60 * 60 * 1000;
}

// MEET-005: overdue only from the next UB day, and only while someone has not been evaluated yet.
function isOverdue(dateStr: string, targets: { status: string }[]): boolean {
  return isPastDue(dateStr) && targets.some((t) => t.status !== "evaluated");
}


function ScoreBadge({ score }: { score: number }) {
  const cls = scoreTextClass(score); // Q-03
  return <span className={`text-xs font-semibold ${cls}`}>{score}%</span>;
}

export default async function MeetingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;
  const perms = await getMyPermissions();
  const canManage   = perms.includes("*") || perms.includes("meeting:manage");
  const canEvaluate = perms.includes("*") || perms.includes("meeting:evaluate");
  const currentUserId = session.user.id;

  const result = await getMeetingById(id);

  if (!result.ok) {
    if (result.error === "FORBIDDEN") redirect("/forbidden");
    notFound();
  }

  const meeting = result.data;

  const hasEvaluated = meeting.assignments.some((a) =>
    a.targets.some((t) => t.status === "evaluated"),
  );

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
            <div className="flex items-center gap-2">
              <EditMeetingDialog meeting={meeting} />
              <DeleteMeetingButton meetingId={meeting.id} hasEvaluated={hasEvaluated} />
            </div>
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
            {meeting.assignments.map((a, idx) => {
              const combinedScore  = calcAssignmentScore(a.targets);
              const evaluatedCount = a.targets.filter((t) => t.status === "evaluated").length;
              return (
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
                        <div className="mt-1 flex flex-wrap items-center gap-3">
                          {a.dueDate && (
                            <span
                              className={`inline-flex items-center gap-1 text-xs ${
                                isOverdue(a.dueDate, a.targets)
                                  ? "text-red-600 dark:text-red-400 font-semibold"
                                  : isDueSoon(a.dueDate)
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-muted-foreground"
                              }`}
                            >
                              <CalendarClock className="h-3.5 w-3.5" />
                              {formatDate(a.dueDate)}
                              {isOverdue(a.dueDate, a.targets) && " — хугацаа хэтэрсэн"}
                            </span>
                          )}
                          {a.targets.length > 0 && (
                            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                              {combinedScore !== null && (
                                <>
                                  <span>Нэгдсэн оноо:</span>
                                  <ScoreBadge score={combinedScore} />
                                  <span className="text-muted-foreground/40">·</span>
                                </>
                              )}
                              <span>
                                {evaluatedCount}/{a.targets.length} үнэлэгдсэн
                                {a.targets.length > evaluatedCount && combinedScore !== null && (
                                  <> · дундажид зөвхөн үнэлэгдсэн</>
                                )}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-2 shrink-0">
                        {canManage && (
                          <>
                            <EditAssignmentDialog assignment={a} />
                            <DeleteAssignmentButton assignmentId={a.id} hasEvaluated={evaluatedCount > 0} />
                          </>
                        )}
                        <AddTargetsDialog
                          assignmentId={a.id}
                          positions={positions}
                          users={orgUsers}
                        />
                      </div>
                    )}
                  </div>

                  {/* Targets */}
                  <div className="px-5 py-3">
                    {a.targets.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Хариуцагч байхгүй.</p>
                    ) : (
                      <div className="space-y-2">
                        {a.targets.map((t) => (
                          <TargetRow
                            key={t.id}
                            target={t}
                            currentUserId={currentUserId}
                            canEvaluate={canEvaluate}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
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
