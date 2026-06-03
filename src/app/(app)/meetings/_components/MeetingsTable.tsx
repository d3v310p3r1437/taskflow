"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Hash, Trash2 } from "lucide-react";
import { DataTable, ConfirmDialog, type ColumnDef, StatusBadge } from "@/components/shared";
import { useHasPermission } from "@/components/providers/permissions-provider";
import { deleteMeeting } from "@/server/actions/meetings";
import type { MeetingRow } from "@/server/actions/meetings";

function ProgressBadge({ done, total }: { done: number; total: number }) {
  if (total === 0) return <span className="text-xs text-muted-foreground">Үүрэггүй</span>;
  const pct = Math.round((done / total) * 100);
  const variant =
    pct === 100 ? "success" : pct >= 50 ? "info" : pct > 0 ? "warning" : "neutral";
  return (
    <div className="flex items-center gap-2">
      <StatusBadge variant={variant} label={`${done}/${total}`} />
      <span className="text-xs text-muted-foreground">{pct}%</span>
    </div>
  );
}

export function MeetingsTable({ data }: { data: MeetingRow[] }) {
  const router = useRouter();
  const canUpdate = useHasPermission("meetings:update");
  const canDelete = useHasPermission("meetings:delete");

  const [deleteTarget, setDeleteTarget] = useState<MeetingRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleDeleteConfirm() {
    if (!deleteTarget) return Promise.resolve();
    setDeleteError(null);
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deleteMeeting(deleteTarget.id);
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

  const columns: ColumnDef<MeetingRow>[] = [
    {
      key: "title",
      header: "Хурлын гарчиг",
      sortable: true,
      render: (row) => (
        <Link
          href={`/meetings/${row.id}`}
          className="font-medium text-foreground hover:text-primary transition-colors"
        >
          {row.title}
          {row.meetingNo && (
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">#{row.meetingNo}</span>
          )}
        </Link>
      ),
    },
    {
      key: "meetingDate",
      header: "Огноо",
      sortable: true,
      width: "150px",
      render: (row) => (
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <CalendarDays className="h-3.5 w-3.5" />
          {row.meetingDate}
        </span>
      ),
    },
    {
      key: "meetingNo",
      header: "Дугаар",
      width: "120px",
      render: (row) =>
        row.meetingNo ? (
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <Hash className="h-3 w-3" />
            {row.meetingNo}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground/50">—</span>
        ),
    },
    {
      key: "taskTotal",
      header: "Үүрэг / Биелэлт",
      width: "160px",
      render: (row) => (
        <ProgressBadge done={row.taskDone} total={row.taskTotal} />
      ),
    },
    {
      key: "id",
      header: "",
      width: "96px",
      render: (row) => (
        <div className="flex items-center gap-1">
          {canUpdate && (
            <button
              onClick={() => router.push(`/meetings/${row.id}/edit`)}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1"
            >
              Засах
            </button>
          )}
          {canDelete && (
            <button
              onClick={() => { setDeleteError(null); setDeleteTarget(row); }}
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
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
    <>
      <DataTable
        columns={columns}
        data={data}
        searchKey="title"
        searchPlaceholder="Хурал хайх..."
        rowKey="id"
        emptyTitle="Хурал бүртгэгдээгүй байна"
        emptyDescription="«Хурал нэмэх» товч дарж хурал бүртгэнэ үү."
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) { setDeleteTarget(null); setDeleteError(null); } }}
        title={`"${deleteTarget?.title ?? ""}" хуралыг устгах уу?`}
        description={deleteError ?? "Устгасан хуралыг сэргээх боломжгүй."}
        onConfirm={handleDeleteConfirm}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </>
  );
}
