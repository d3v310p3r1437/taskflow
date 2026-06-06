"use client";

import { useState, Fragment } from "react";
import Link from "next/link";
import { ExternalLink, ChevronDown, ChevronRight, Users } from "lucide-react";
import { StatusBadge } from "@/components/shared";
import { AddMeetingTasksDialog } from "../../_components";
import { useHasPermission } from "@/components/providers/permissions-provider";
import type { MeetingDetail, MeetingDialogData, MeetingTaskRow } from "@/server/actions/meetings";

const PRIORITY_LABEL: Record<string, string> = {
  low: "Бага", medium: "Дунд", high: "Өндөр", urgent: "Яаралтай",
};
const STATUS_META: Record<string, { label: string; variant: "neutral"|"info"|"warning"|"success"|"danger" }> = {
  todo:        { label: "Хийгдээгүй",      variant: "neutral" },
  in_progress: { label: "Хийгдэж байна",  variant: "info" },
  review:      { label: "Хянагдаж байна", variant: "warning" },
  done:        { label: "Дууссан",         variant: "success" },
  cancelled:   { label: "Цуцлагдсан",     variant: "danger" },
};
const PRIORITY_VARIANT: Record<string, "neutral"|"info"|"warning"|"danger"> = {
  low: "neutral", medium: "info", high: "warning", urgent: "danger",
};

interface Props {
  meeting: MeetingDetail;
  dialogData: MeetingDialogData;
}

export function MeetingDetailClient({ meeting, dialogData }: Props) {
  const [dialogOpen, setDialogOpen]       = useState(false);
  const [collapsed, setCollapsed]         = useState<Set<string>>(new Set());
  const canCreate = useHasPermission("meetings:create");

  // Separate top-level tasks from children
  const topLevel   = meeting.taskList.filter((t) => !t.parentTaskId);
  const childrenOf = new Map<string, MeetingTaskRow[]>();
  for (const t of meeting.taskList) {
    if (t.parentTaskId) {
      if (!childrenOf.has(t.parentTaskId)) childrenOf.set(t.parentTaskId, []);
      childrenOf.get(t.parentTaskId)!.push(t);
    }
  }

  function toggleCollapse(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  return (
    <>
      {canCreate && (
        <button
          onClick={() => setDialogOpen(true)}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          + Үүрэг нэмэх
        </button>
      )}

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Гүйцэтгэгч</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Өгөгдсөн үүрэг</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground w-36">Биелэлт</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground w-28">Статус</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground w-16">Явц</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground w-24">Эрэмбэ</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground w-28">Хугацаа</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground w-28">Үнэлгээ</th>
              <th className="px-4 py-3 w-10" />
            </tr>
          </thead>
          <tbody>
            {topLevel.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                  Үүрэг байхгүй байна. «Үүрэг нэмэх» товч дарж нэмнэ үү.
                </td>
              </tr>
            ) : (
              topLevel.map((t) => {
                const sm = STATUS_META[t.status] ?? STATUS_META.todo;
                const children = childrenOf.get(t.id) ?? [];
                const isGroupParent = t.childCount > 0;
                const isCollapsed   = collapsed.has(t.id);

                return (
                  <Fragment key={t.id}>
                    {/* Top-level row */}
                    <tr
                      className={`border-t border-border transition-colors ${
                        isGroupParent ? "bg-muted/10 hover:bg-muted/25" : "hover:bg-muted/20"
                      }`}
                    >
                      {/* Assignee column */}
                      <td className="px-4 py-3">
                        {isGroupParent ? (
                          <button
                            onClick={() => toggleCollapse(t.id)}
                            className="flex items-center gap-1.5 text-sm font-medium hover:text-primary transition-colors"
                          >
                            {isCollapsed
                              ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              : <ChevronDown  className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            }
                            {t.assigneeName ? (
                              <span className="text-foreground">{t.assigneeName}</span>
                            ) : (
                              <>
                                <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                <span className="text-muted-foreground">Бүлэг</span>
                              </>
                            )}
                            <span className="text-xs text-muted-foreground">({children.length})</span>
                          </button>
                        ) : (
                          <span className="font-medium text-foreground">
                            {t.assigneeName ?? "—"}
                          </span>
                        )}
                      </td>

                      {/* Title column */}
                      <td className="px-4 py-3">
                        <span className={`text-foreground ${isGroupParent ? "font-medium" : ""}`}>
                          {t.title}
                        </span>
                      </td>

                      {/* Биелэлт: сүүлийн явцын тэмдэглэл */}
                      <td className="px-4 py-3">
                        {t.lastProgressNote ? (
                          <span
                            className="text-sm text-foreground block max-w-[180px] truncate"
                            title={t.lastProgressNote}
                          >
                            {t.lastProgressNote.length > 50
                              ? t.lastProgressNote.slice(0, 50) + "…"
                              : t.lastProgressNote}
                          </span>
                        ) : isGroupParent ? (
                          <span className="text-sm text-muted-foreground">
                            {children.filter((c) => c.status === "done").length}/{children.length} даалгавар
                          </span>
                        ) : t.progressPercent > 0 ? (
                          <span className="text-sm text-muted-foreground">{t.progressPercent}%</span>
                        ) : (
                          <span className="text-sm text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge variant={sm.variant} label={sm.label} />
                      </td>
                      <td className="px-4 py-3 text-foreground">{t.progressPercent}%</td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          variant={PRIORITY_VARIANT[t.priority] ?? "neutral"}
                          label={PRIORITY_LABEL[t.priority] ?? t.priority}
                        />
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">{t.dueDate ?? "—"}</td>
                      <td className="px-4 py-3">
                        {isGroupParent ? (
                          <span className="text-sm text-muted-foreground">—</span>
                        ) : t.awaitingEvaluation ? (
                          <StatusBadge variant="warning" label="Хүлээж буй" />
                        ) : t.evaluationScore !== null && t.evaluationMaxScore !== null ? (
                          <span className="text-sm font-medium text-foreground">
                            {t.evaluationScore}/{t.evaluationMaxScore}
                          </span>
                        ) : (
                          <span className="text-sm text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/meeting-tasks/${t.id}`}
                          className="text-muted-foreground hover:text-primary transition-colors"
                          title="Дэлгэрэнгүй харах"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>

                    {/* Child rows — shown when parent is expanded */}
                    {isGroupParent && !isCollapsed &&
                      children.map((child) => {
                        const csm = STATUS_META[child.status] ?? STATUS_META.todo;
                        return (
                          <tr
                            key={child.id}
                            className="border-t border-border/50 bg-muted/5 hover:bg-muted/15 transition-colors"
                          >
                            <td className="py-2.5 pl-10 pr-4">
                              <span className="text-sm text-foreground/80">
                                {child.assigneeName ?? "—"}
                              </span>
                            </td>
                            <td className="px-4 py-2.5">
                              <span className="text-sm text-foreground/80">{child.title}</span>
                            </td>
                            {/* Биелэлт: дэд үүрэгт сүүлийн явцын тэмдэглэл */}
                            <td className="px-4 py-2.5">
                              {child.lastProgressNote ? (
                                <span
                                  className="text-sm text-foreground/80 block max-w-[180px] truncate"
                                  title={child.lastProgressNote}
                                >
                                  {child.lastProgressNote.length > 50
                                    ? child.lastProgressNote.slice(0, 50) + "…"
                                    : child.lastProgressNote}
                                </span>
                              ) : child.progressPercent > 0 ? (
                                <span className="text-sm text-muted-foreground">{child.progressPercent}%</span>
                              ) : (
                                <span className="text-sm text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge variant={csm.variant} label={csm.label} />
                            </td>
                            <td className="px-4 py-2.5 text-sm text-foreground/80">
                              {child.progressPercent}%
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge
                                variant={PRIORITY_VARIANT[child.priority] ?? "neutral"}
                                label={PRIORITY_LABEL[child.priority] ?? child.priority}
                              />
                            </td>
                            <td className="px-4 py-2.5 text-muted-foreground text-xs">
                              {child.dueDate ?? "—"}
                            </td>
                            <td className="px-4 py-2.5">
                              {child.awaitingEvaluation ? (
                                <StatusBadge variant="warning" label="Хүлээж буй" />
                              ) : child.evaluationScore !== null && child.evaluationMaxScore !== null ? (
                                <span className="text-sm font-medium text-foreground">
                                  {child.evaluationScore}/{child.evaluationMaxScore}
                                </span>
                              ) : (
                                <span className="text-sm text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <Link
                                href={`/meeting-tasks/${child.id}`}
                                className="text-muted-foreground hover:text-primary transition-colors"
                                title="Дэлгэрэнгүй харах"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </Link>
                            </td>
                          </tr>
                        );
                      })
                    }
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <AddMeetingTasksDialog
        meetingId={meeting.id}
        data={dialogData}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
      />
    </>
  );
}
