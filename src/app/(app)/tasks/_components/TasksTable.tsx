"use client";

import Link from "next/link";
import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Pencil, CalendarDays, Trash2, Users, ChevronDown, ChevronRight } from "lucide-react";
import { DataTable, StatusBadge, ConfirmDialog, type ColumnDef } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import type { TaskRow } from "@/server/actions/tasks";
import { deleteTask } from "@/server/actions/tasks";
import { formatDate } from "@/lib/utils";

// ── Maps ──────────────────────────────────────────────────────

const PRIORITY_MAP: Record<string, { variant: "neutral" | "info" | "warning" | "danger"; label: string }> = {
  low:    { variant: "neutral", label: "Бага" },
  medium: { variant: "info",    label: "Дунд" },
  high:   { variant: "warning", label: "Өндөр" },
  urgent: { variant: "danger",  label: "Яаралтай" },
};

const STATUS_MAP: Record<string, { variant: "neutral" | "info" | "warning" | "success" | "danger"; label: string }> = {
  todo:        { variant: "neutral", label: "Хийгдээгүй" },
  in_progress: { variant: "info",    label: "Хийгдэж байна" },
  review:      { variant: "warning", label: "Хянагдаж байна" },
  done:        { variant: "success", label: "Дууссан" },
  cancelled:   { variant: "danger",  label: "Цуцлагдсан" },
};

const ALL_STATUSES = ["todo", "in_progress", "review", "done", "cancelled"] as const;
const ALL_PRIORITIES = ["low", "medium", "high", "urgent"] as const;

// ── Component ─────────────────────────────────────────────────

export function TasksTable({ data }: { data: TaskRow[] }) {
  const router = useRouter();
  const perms = usePermissions();
  const canUpdate = perms.includes("*") || perms.includes("tasks:update");
  const canDelete = perms.includes("*") || perms.includes("tasks:delete");

  const [statusFilter, setStatusFilter]     = useState<string>("");
  const [priorityFilter, setPriorityFilter] = useState<string>("");
  const [deleteTarget, setDeleteTarget]     = useState<TaskRow | null>(null);
  const [deleteError, setDeleteError]       = useState<string | null>(null);
  const [expanded, setExpanded]             = useState<Set<string>>(new Set());
  const [, startTransition] = useTransition();

  // Build children map from ALL data (not filtered) for expand content
  const childrenOf = useMemo(() => {
    const map = new Map<string, TaskRow[]>();
    for (const row of data) {
      if (row.parentTaskId) {
        if (!map.has(row.parentTaskId)) map.set(row.parentTaskId, []);
        map.get(row.parentTaskId)!.push(row);
      }
    }
    return map;
  }, [data]);

  // Status/priority filtered result
  const filtered = useMemo(() => {
    return data.filter((row) => {
      if (statusFilter   && row.status   !== statusFilter)   return false;
      if (priorityFilter && row.priority !== priorityFilter) return false;
      return true;
    });
  }, [data, statusFilter, priorityFilter]);

  // Only top-level rows: no parentTaskId, or parent not visible in filtered set
  const filteredParentIds = useMemo(() => new Set(filtered.map((r) => r.id)), [filtered]);
  const topLevel = useMemo(
    () => filtered.filter((r) => !r.parentTaskId || !filteredParentIds.has(r.parentTaskId)),
    [filtered, filteredParentIds],
  );

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function handleDeleteConfirm() {
    if (!deleteTarget) return Promise.resolve();
    setDeleteError(null);
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deleteTask(deleteTarget.id);
        if (!result.ok) {
          setDeleteError(result.error);
          resolve();
          return;
        }
        setDeleteTarget(null);
        router.refresh();
        resolve();
      });
    });
  }

  const columns: ColumnDef<TaskRow>[] = [
    {
      key: "title",
      header: "Үүрэг",
      sortable: true,
      render: (row) => (
        <div className="flex flex-col gap-0.5">
          <Link
            href={`/tasks/${row.id}`}
            className="font-medium text-foreground hover:text-primary hover:underline underline-offset-2 transition-colors"
          >
            {row.title}
          </Link>
        </div>
      ),
    },
    {
      key: "assigneeName",
      header: "Гүйцэтгэгч",
      render: (row) => {
        if (row.childCount > 0) {
          const isExpd = expanded.has(row.id);
          return (
            <button
              onClick={() => toggleExpanded(row.id)}
              className="flex items-center gap-1.5 text-left hover:opacity-80 transition-opacity"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 shrink-0">
                <Users className="h-3.5 w-3.5 text-primary" />
              </span>
              <span className="text-sm font-medium text-primary">
                Бүлэг ({row.childCount} хүн)
              </span>
              {isExpd
                ? <ChevronDown  className="h-3.5 w-3.5 text-primary shrink-0" />
                : <ChevronRight className="h-3.5 w-3.5 text-primary shrink-0" />
              }
            </button>
          );
        }
        return (
          <div className="flex items-center gap-2">
            {row.assigneeAvatar ? (
              <img
                src={row.assigneeAvatar}
                alt={row.assigneeName ?? ""}
                className="h-6 w-6 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                {(row.assigneeName ?? "?")[0]?.toUpperCase()}
              </span>
            )}
            <span className="text-sm text-foreground">{row.assigneeName ?? "—"}</span>
          </div>
        );
      },
    },
    {
      key: "priority",
      header: "Эрэмбэ",
      sortable: true,
      render: (row) => {
        const p = PRIORITY_MAP[row.priority] ?? PRIORITY_MAP.medium;
        return <StatusBadge variant={p.variant} label={p.label} />;
      },
    },
    {
      key: "status",
      header: "Статус",
      render: (row) => {
        const s = STATUS_MAP[row.status] ?? STATUS_MAP.todo;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge variant={s.variant} label={s.label} dot />
            {row.awaitingEvaluation && (
              <StatusBadge variant="warning" label="Үнэлгээ хүлээж буй" />
            )}
          </div>
        );
      },
    },
    {
      key: "dueDate",
      header: "Эцсийн хугацаа",
      render: (row) => {
        if (!row.dueDate) return <span className="text-muted-foreground text-sm">—</span>;
        const d = new Date(row.dueDate);
        const overdue = row.status !== "done" && row.status !== "cancelled" && d < new Date();
        return (
          <span className={overdue ? "text-destructive text-sm font-medium" : "text-muted-foreground text-sm"}>
            {formatDate(d)}
          </span>
        );
      },
    },
    {
      key: "progressPercent",
      header: "Явц",
      render: (row) => (
        <div className="flex items-center gap-2 min-w-[80px]">
          <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${row.progressPercent}%` }}
            />
          </div>
          <span className="text-xs text-muted-foreground w-8 text-right">{row.progressPercent}%</span>
        </div>
      ),
    },
    {
      key: "evaluationScore",
      header: "Үнэлгээ",
      render: (row) => {
        if (row.childCount > 0) return <span className="text-sm text-muted-foreground">—</span>;
        if (row.awaitingEvaluation) {
          return <StatusBadge variant="warning" label="Хүлээж буй" />;
        }
        if (row.evaluationScore !== null && row.evaluationMaxScore !== null) {
          return (
            <span className="text-sm font-medium text-foreground">
              {row.evaluationScore}/{row.evaluationMaxScore}
            </span>
          );
        }
        return <span className="text-sm text-muted-foreground">—</span>;
      },
    },
    {
      key: "planItemTitle",
      header: "Холбоо зорилт",
      render: (row) => (
        <span className="text-sm text-muted-foreground truncate max-w-[140px] block">
          {row.planItemTitle ?? "—"}
        </span>
      ),
    },
    {
      key: "meetingTitle",
      header: "Хурал",
      render: (row) =>
        row.meetingId && row.meetingTitle ? (
          <Link
            href={`/meetings/${row.meetingId}`}
            className="flex items-center gap-1 text-sm text-primary hover:underline underline-offset-2 max-w-[140px] truncate"
            title={row.meetingTitle}
          >
            <CalendarDays className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{row.meetingTitle}</span>
          </Link>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        ),
    },
    {
      key: "id",
      header: "Үйлдэл",
      width: "80px",
      render: (row) => (
        <div className="flex items-center gap-1">
          <Link
            href={`/tasks/${row.id}`}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Дэлгэрэнгүй харах"
          >
            <Eye className="h-3.5 w-3.5" />
          </Link>
          {canUpdate && row.status !== "done" && row.status !== "cancelled" && row.childCount === 0 && (
            <Link
              href={`/tasks/${row.id}/edit`}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Засах"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Link>
          )}
          {canDelete && (
            <button
              onClick={() => { setDeleteError(null); setDeleteTarget(row); }}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              title="Устгах"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">Бүх статус</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_MAP[s].label}</option>
          ))}
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">Бүх эрэмбэ</option>
          {ALL_PRIORITIES.map((p) => (
            <option key={p} value={p}>{PRIORITY_MAP[p].label}</option>
          ))}
        </select>
      </div>

      <DataTable
        columns={columns}
        data={topLevel}
        searchKey="title"
        searchPlaceholder="Гарчгаар хайх..."
        rowKey="id"
        emptyTitle="Даалгавар олдсонгүй"
        emptyDescription="Шинэ даалгавар нэмнэ үү."
        renderChildRows={(row) => {
          if (row.childCount === 0 || !expanded.has(row.id)) return null;
          const children = childrenOf.get(row.id) ?? [];
          if (children.length === 0) return null;
          return (
            <>
              {children.map((child) => {
                const sm = STATUS_MAP[child.status]   ?? STATUS_MAP.todo;
                const pm = PRIORITY_MAP[child.priority] ?? PRIORITY_MAP.medium;
                return (
                  <tr key={child.id} className="border-t border-border/50 bg-muted/5 hover:bg-muted/15 transition-colors">
                    {/* Title — indented */}
                    <td className="py-2.5 pl-10 pr-4">
                      <Link
                        href={`/tasks/${child.id}`}
                        className="text-sm text-foreground/80 hover:text-primary hover:underline underline-offset-2 transition-colors"
                      >
                        {child.title}
                      </Link>
                    </td>
                    {/* Assignee */}
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        {child.assigneeAvatar ? (
                          <img src={child.assigneeAvatar} alt="" className="h-6 w-6 rounded-full object-cover" />
                        ) : (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">
                            {(child.assigneeName ?? "?")[0]?.toUpperCase()}
                          </span>
                        )}
                        <span className="text-sm text-foreground/80">{child.assigneeName ?? "—"}</span>
                      </div>
                    </td>
                    {/* Priority */}
                    <td className="px-4 py-2.5">
                      <StatusBadge variant={pm.variant} label={pm.label} />
                    </td>
                    {/* Status */}
                    <td className="px-4 py-2.5">
                      <StatusBadge variant={sm.variant} label={sm.label} dot />
                    </td>
                    {/* Due date */}
                    <td className="px-4 py-2.5 text-sm text-muted-foreground">
                      {child.dueDate ? formatDate(new Date(child.dueDate)) : "—"}
                    </td>
                    {/* Progress */}
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2 min-w-[80px]">
                        <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary transition-all"
                            style={{ width: `${child.progressPercent}%` }}
                          />
                        </div>
                        <span className="text-xs text-muted-foreground w-8 text-right">{child.progressPercent}%</span>
                      </div>
                    </td>
                    {/* Evaluation */}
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
                    {/* Plan item */}
                    <td className="px-4 py-2.5 text-sm text-muted-foreground truncate max-w-[140px]">
                      {child.planItemTitle ?? "—"}
                    </td>
                    {/* Meeting */}
                    <td className="px-4 py-2.5 text-sm text-muted-foreground">
                      {child.meetingTitle ?? "—"}
                    </td>
                    {/* Actions */}
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/tasks/${child.id}`}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="Дэлгэрэнгүй харах"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </>
          );
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) { setDeleteTarget(null); setDeleteError(null); } }}
        title={`"${deleteTarget?.title ?? ""}" даалгаврыг устгах уу?`}
        description={deleteError ?? "Устгасан даалгаврыг сэргээх боломжгүй."}
        onConfirm={handleDeleteConfirm}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </div>
  );
}
