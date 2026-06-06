"use client";

import { useState, Fragment } from "react";
import Link from "next/link";
import { ExternalLink, ChevronDown, ChevronRight, Users, CalendarDays } from "lucide-react";
import { StatusBadge } from "@/components/shared";
import { useHasPermission } from "@/components/providers/permissions-provider";
import type { MeetingTasksRow } from "@/server/actions/tasks";

const PRIORITY_LABEL: Record<string, string> = {
  low: "Бага", medium: "Дунд", high: "Өндөр", urgent: "Яаралтай",
};
const STATUS_META: Record<string, { label: string; variant: "neutral" | "info" | "warning" | "success" | "danger" }> = {
  todo:        { label: "Хийгдээгүй",      variant: "neutral" },
  in_progress: { label: "Хийгдэж байна",  variant: "info" },
  review:      { label: "Хянагдаж байна", variant: "warning" },
  done:        { label: "Дууссан",         variant: "success" },
  cancelled:   { label: "Цуцлагдсан",     variant: "danger" },
};
const PRIORITY_VARIANT: Record<string, "neutral" | "info" | "warning" | "danger"> = {
  low: "neutral", medium: "info", high: "warning", urgent: "danger",
};

interface Props {
  data: MeetingTasksRow[];
}

export function MeetingTasksTable({ data }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const canViewMeeting = useHasPermission("meetings:list");

  // Group tasks by meetingId
  const meetingOrder: string[] = [];
  const meetingMeta = new Map<string, { title: string; date: string | null }>();
  const tasksByMeeting = new Map<string, MeetingTasksRow[]>();

  for (const t of data) {
    const mid = t.meetingId ?? "__none__";
    if (!tasksByMeeting.has(mid)) {
      meetingOrder.push(mid);
      tasksByMeeting.set(mid, []);
      meetingMeta.set(mid, { title: t.meetingTitle ?? "Хурал", date: (t as MeetingTasksRow & { meetingDate?: string | null }).meetingDate ?? null });
    }
    tasksByMeeting.get(mid)!.push(t);
  }

  // Per-meeting children map
  function buildChildrenOf(rows: MeetingTasksRow[]) {
    const map = new Map<string, MeetingTasksRow[]>();
    for (const t of rows) {
      if (t.parentTaskId) {
        if (!map.has(t.parentTaskId)) map.set(t.parentTaskId, []);
        map.get(t.parentTaskId)!.push(t);
      }
    }
    return map;
  }

  function toggleCollapse(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  if (data.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
        Хурлын үүрэг байхгүй байна.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {meetingOrder.map((mid) => {
        const rows = tasksByMeeting.get(mid)!;
        const meta = meetingMeta.get(mid)!;
        const childrenOf = buildChildrenOf(rows);
        const topLevel = rows.filter((t) => !t.parentTaskId);

        return (
          <div key={mid} className="rounded-lg border border-border overflow-hidden">
            {/* Meeting header */}
            <div className="flex items-center gap-3 px-4 py-3 bg-muted/40 border-b border-border">
              <CalendarDays className="h-4 w-4 text-primary shrink-0" />
              {canViewMeeting && mid !== "__none__" ? (
                <Link
                  href={`/meetings/${mid}`}
                  className="text-sm font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 transition-colors"
                >
                  {meta.title}
                </Link>
              ) : (
                <span className="text-sm font-semibold text-foreground">{meta.title}</span>
              )}
              {meta.date && (
                <span className="text-xs text-muted-foreground">{meta.date}</span>
              )}
              <span className="ml-auto text-xs text-muted-foreground">
                {rows.filter((t) => !t.parentTaskId || t.childCount === 0).length === 0
                  ? `${rows.length} үүрэг`
                  : `${rows.filter((r) => r.childCount === 0 && r.assignedTo !== null).length} үүрэг`}
              </span>
            </div>

            {/* Task table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/20">
                  <tr>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Гүйцэтгэгч</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Өгөгдсөн үүрэг</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground w-36">Биелэлт</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground w-28">Статус</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground w-16">Явц</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground w-24">Эрэмбэ</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground w-28">Хугацаа</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground w-28">Үнэлгээ</th>
                    <th className="px-4 py-2.5 w-10" />
                  </tr>
                </thead>
                <tbody>
                  {topLevel.map((t) => {
                    const sm = STATUS_META[t.status] ?? STATUS_META.todo;
                    const children = childrenOf.get(t.id) ?? [];
                    const isGroupParent = t.childCount > 0;
                    const isCollapsed = collapsed.has(t.id);

                    return (
                      <Fragment key={t.id}>
                        <tr
                          className={`border-t border-border transition-colors ${
                            isGroupParent ? "bg-muted/10 hover:bg-muted/25" : "hover:bg-muted/20"
                          }`}
                        >
                          {/* Гүйцэтгэгч */}
                          <td className="px-4 py-3">
                            {isGroupParent ? (
                              <button
                                onClick={() => toggleCollapse(t.id)}
                                className="flex items-center gap-1.5 text-sm font-medium hover:text-primary transition-colors"
                              >
                                {isCollapsed
                                  ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                  : <ChevronDown  className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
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
                              <span className="font-medium text-foreground">{t.assigneeName ?? "—"}</span>
                            )}
                          </td>

                          {/* Үүрэг */}
                          <td className="px-4 py-3">
                            <span className={`text-foreground ${isGroupParent ? "font-medium" : ""}`}>
                              {t.title}
                            </span>
                          </td>

                          {/* Биелэлт */}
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

                          {/* Статус */}
                          <td className="px-4 py-3">
                            <StatusBadge variant={sm.variant} label={sm.label} />
                          </td>

                          {/* Явц */}
                          <td className="px-4 py-3 text-foreground">{t.progressPercent}%</td>

                          {/* Эрэмбэ */}
                          <td className="px-4 py-3">
                            <StatusBadge
                              variant={PRIORITY_VARIANT[t.priority] ?? "neutral"}
                              label={PRIORITY_LABEL[t.priority] ?? t.priority}
                            />
                          </td>

                          {/* Хугацаа */}
                          <td className="px-4 py-3 text-muted-foreground text-xs">{t.dueDate ?? "—"}</td>

                          {/* Үнэлгээ */}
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

                          {/* Холбоос */}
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

                        {/* Child rows */}
                        {isGroupParent && !isCollapsed &&
                          children.map((child) => {
                            const csm = STATUS_META[child.status] ?? STATUS_META.todo;
                            return (
                              <tr
                                key={child.id}
                                className="border-t border-border/50 bg-muted/5 hover:bg-muted/15 transition-colors"
                              >
                                <td className="py-2.5 pl-10 pr-4">
                                  <span className="text-sm text-foreground/80">{child.assigneeName ?? "—"}</span>
                                </td>
                                <td className="px-4 py-2.5">
                                  <span className="text-sm text-foreground/80">{child.title}</span>
                                </td>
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
                                <td className="px-4 py-2.5 text-sm text-foreground/80">{child.progressPercent}%</td>
                                <td className="px-4 py-2.5">
                                  <StatusBadge
                                    variant={PRIORITY_VARIANT[child.priority] ?? "neutral"}
                                    label={PRIORITY_LABEL[child.priority] ?? child.priority}
                                  />
                                </td>
                                <td className="px-4 py-2.5 text-muted-foreground text-xs">{child.dueDate ?? "—"}</td>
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
                                    href={`/tasks/${child.id}`}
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
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
