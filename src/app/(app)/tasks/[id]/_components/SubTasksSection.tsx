"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, ChevronRight } from "lucide-react";
import { createTask } from "@/server/actions/tasks";
import { StatusBadge } from "@/components/shared";
import type { SubTaskRow } from "@/server/actions/tasks";

const STATUS_MAP: Record<string, { variant: "neutral" | "info" | "warning" | "success" | "danger"; label: string }> = {
  todo:        { variant: "neutral", label: "Хийгдэхгүй" },
  in_progress: { variant: "info",    label: "Хийгдэж байна" },
  review:      { variant: "warning", label: "Хянагдаж байна" },
  done:        { variant: "success", label: "Дууссан" },
  cancelled:   { variant: "danger",  label: "Цуцлагдсан" },
};

interface OrgUser { id: string; name: string }

interface SubTasksSectionProps {
  parentTaskId: string;
  parentOrgId: string;
  subTasks: SubTaskRow[];
  orgUsers: OrgUser[];
  canCreate: boolean;
}

export function SubTasksSection({
  parentTaskId,
  parentOrgId,
  subTasks,
  orgUsers,
  canCreate,
}: SubTasksSectionProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showForm, setShowForm]     = useState(false);
  const [title, setTitle]           = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [error, setError]           = useState<string | null>(null);

  function handleAdd() {
    if (!title.trim()) {
      setError("Гарчиг заавал шаардлагатай.");
      return;
    }
    if (!assignedTo) {
      setError("Гүйцэтгэгч заавал шаардлагатай.");
      return;
    }
    setError(null);

    const fd = new FormData();
    fd.append("title",        title.trim());
    fd.append("assignedTo",   assignedTo);
    fd.append("parentTaskId", parentTaskId);
    fd.append("organizationId", parentOrgId);

    startTransition(async () => {
      const result = await createTask(fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setTitle("");
      setAssignedTo("");
      setShowForm(false);
      router.refresh();
    });
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground">
          Дэд үүрэг
          {subTasks.length > 0 && (
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              ({subTasks.length})
            </span>
          )}
        </h2>
        {canCreate && !showForm && (
          <button
            onClick={() => setShowForm(true)}
            className="flex items-center gap-1.5 text-sm text-primary hover:underline underline-offset-2"
          >
            <Plus className="h-4 w-4" />
            Дэд үүрэг нэмэх
          </button>
        )}
      </div>

      {/* Inline add form */}
      {showForm && (
        <div className="rounded-lg border border-border bg-card p-4 space-y-3">
          <div className="space-y-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Дэд үүргийн гарчиг..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              disabled={isPending}
              autoFocus
            />
            <select
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              disabled={isPending}
            >
              <option value="">— Гүйцэтгэгч сонгох —</option>
              {orgUsers.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
            {error && (
              <p className="text-sm text-destructive">{error}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleAdd}
              disabled={isPending}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
            >
              {isPending ? "Хадгалж байна..." : "Хадгалах"}
            </button>
            <button
              onClick={() => { setShowForm(false); setError(null); setTitle(""); setAssignedTo(""); }}
              disabled={isPending}
              className="rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              Болих
            </button>
          </div>
        </div>
      )}

      {/* Sub-task list */}
      {subTasks.length === 0 && !showForm ? (
        <p className="text-sm text-muted-foreground">Дэд үүрэг байхгүй байна.</p>
      ) : (
        <div className="space-y-2">
          {subTasks.map((sub) => {
            const statusInfo = STATUS_MAP[sub.status] ?? STATUS_MAP.todo;
            return (
              <div
                key={sub.id}
                className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 hover:bg-muted/30 transition-colors"
              >
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <div className="flex-1 min-w-0">
                  <Link
                    href={`/tasks/${sub.id}`}
                    className="text-sm font-medium text-foreground hover:text-primary hover:underline underline-offset-2 transition-colors"
                  >
                    {sub.title}
                  </Link>
                  {sub.assigneeName && (
                    <p className="text-xs text-muted-foreground mt-0.5">{sub.assigneeName}</p>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <StatusBadge variant={statusInfo.variant} label={statusInfo.label} dot />
                  <div className="flex items-center gap-1.5">
                    <div className="w-14 h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${sub.progressPercent}%` }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground w-7 text-right">
                      {sub.progressPercent}%
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
