"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, Globe, Lock, Trash2, Ban } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataCardField } from "@/components/shared";
import { publishPuzzle, unpublishPuzzle, deletePuzzle, closeWordSearch } from "@/server/actions/wordsearch";
import type { PuzzleListItem } from "@/server/actions/wordsearch";
import { WORDSEARCH_STATUS_LABELS, WORDSEARCH_LANGUAGE_LABELS, WORDSEARCH_MODE_LABELS } from "@/db/schema/wordsearch";
import { WORDSEARCH_STATUS_VARIANT } from "@/lib/wordsearch/status";
import { formatDate } from "@/lib/utils/format";

interface Props {
  puzzles: PuzzleListItem[];
}

function renderModeBadge(p: PuzzleListItem) {
  return <StatusBadge variant={p.mode === "race" ? "warning" : "neutral"} label={WORDSEARCH_MODE_LABELS[p.mode]} />;
}

function renderStatusBadge(p: PuzzleListItem) {
  return (
    <StatusBadge
      variant={WORDSEARCH_STATUS_VARIANT[p.status]}
      label={WORDSEARCH_STATUS_LABELS[p.status]}
      dot
    />
  );
}

export function WordSearchManageClient({ puzzles }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmPublish, setConfirmPublish] = useState<string | null>(null);
  const [confirmUnpublish, setConfirmUnpublish] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState<string | null>(null);

  function refresh() { router.refresh(); }

  function handlePublish(id: string) {
    start(async () => {
      const res = await publishPuzzle(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Нийтлэгдлээ.");
      setConfirmPublish(null);
      refresh();
    });
  }

  function handleUnpublish(id: string) {
    start(async () => {
      const res = await unpublishPuzzle(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Ноорог руу буцлаа.");
      setConfirmUnpublish(null);
      refresh();
    });
  }

  function handleClose(id: string) {
    start(async () => {
      const res = await closeWordSearch(id);
      if (!res.ok) { toast.error(res.error); return; }
      const { autoFinishedCount } = res.data;
      toast.success(autoFinishedCount > 0 ? `Хаагдлаа. ${autoFinishedCount} хэрэглэгчийн явц автоматаар дуусгагдлаа.` : "Хаагдлаа.");
      setConfirmClose(null);
      refresh();
    });
  }

  function handleDelete(id: string) {
    start(async () => {
      const res = await deletePuzzle(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Устгагдлаа.");
      setConfirmDelete(null);
      refresh();
    });
  }

  function renderActions(p: PuzzleListItem) {
    return (
      <>
        <Link
          href={`/wordsearch/manage/${p.id}`}
          className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          title="Дэлгэрэнгүй"
        >
          <Eye className="h-4 w-4" />
        </Link>
        {p.status === "draft" && (
          <button
            onClick={() => setConfirmPublish(p.id)}
            disabled={isPending}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-success transition-colors"
            title="Нийтлэх"
          >
            <Globe className="h-4 w-4" />
          </button>
        )}
        {p.status === "published" && (
          <button
            onClick={() => setConfirmUnpublish(p.id)}
            disabled={isPending}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-warning transition-colors"
            title="Ноорог руу буцаах"
          >
            <Lock className="h-4 w-4" />
          </button>
        )}
        {p.status === "published" && (
          <button
            onClick={() => setConfirmClose(p.id)}
            disabled={isPending}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-danger-emphasis transition-colors"
            title="Хаах"
          >
            <Ban className="h-4 w-4" />
          </button>
        )}
        {(p.status === "draft" || p.status === "collecting") && (
          <button
            onClick={() => setConfirmDelete(p.id)}
            disabled={isPending}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-danger-emphasis transition-colors"
            title="Устгах"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </>
    );
  }

  if (puzzles.length === 0) {
    return (
      <EmptyState
        title="Үг олдог байхгүй байна"
        description="Шинэ үг олдог үүсгэж эхэлнэ үү."
      />
    );
  }

  return (
    <>
      {/* Mobile: карт хэлбэр (<md) */}
      <div className="flex flex-col gap-3 md:hidden">
        {puzzles.map((p) => (
          <div
            key={p.id}
            className="rounded-xl border border-border bg-card p-4"
            style={{ boxShadow: "var(--shadow-sm)" }}
          >
            <Link
              href={`/wordsearch/manage/${p.id}`}
              className="font-semibold text-foreground hover:text-primary transition-colors"
            >
              {p.title}
            </Link>
            <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(p.createdAt)}</p>
            <div className="mt-3 border-t border-border pt-1">
              <DataCardField label="Горим">{renderModeBadge(p)}</DataCardField>
              <DataCardField label="Хэл">{WORDSEARCH_LANGUAGE_LABELS[p.language]}</DataCardField>
              <DataCardField label="Хэмжээ">{p.status === "collecting" ? "—" : `${p.gridRows} × ${p.gridCols}`}</DataCardField>
              <DataCardField label="Байрласан үг">{p.status === "collecting" ? "—" : `${p.placedCount} / ${p.totalCount}`}</DataCardField>
              <DataCardField label="Төлөв">{renderStatusBadge(p)}</DataCardField>
            </div>
            <div className="mt-2 flex flex-wrap justify-end gap-1.5 border-t border-border pt-2">
              {renderActions(p)}
            </div>
          </div>
        ))}
      </div>

      {/* Table (md-с дээш) */}
      <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">Гарчиг</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Горим</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Хэл</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Хэмжээ</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Байрласан үг</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Төлөв</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">Үйлдэл</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {puzzles.map((p) => (
              <tr key={p.id} className="hover:bg-muted/20 transition-colors">
                <td className="px-4 py-3 max-w-xs">
                  <Link href={`/wordsearch/manage/${p.id}`} className="font-medium text-foreground hover:text-primary transition-colors">
                    {p.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(p.createdAt)}</p>
                </td>
                <td className="px-4 py-3 text-center">{renderModeBadge(p)}</td>
                <td className="px-4 py-3 text-center text-muted-foreground">{WORDSEARCH_LANGUAGE_LABELS[p.language]}</td>
                <td className="px-4 py-3 text-center text-muted-foreground">{p.status === "collecting" ? "—" : `${p.gridRows} × ${p.gridCols}`}</td>
                <td className="px-4 py-3 text-center text-muted-foreground">{p.status === "collecting" ? "—" : `${p.placedCount} / ${p.totalCount}`}</td>
                <td className="px-4 py-3 text-center">{renderStatusBadge(p)}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1.5">
                    {renderActions(p)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!confirmPublish}
        onOpenChange={(v) => !v && setConfirmPublish(null)}
        title="Нийтлэх үү?"
        description="Нийтлэгдсэний дараа ажилтнуудад харагдана."
        confirmLabel="Нийтлэх"
        onConfirm={() => { if (confirmPublish) handlePublish(confirmPublish); }}
      />
      <ConfirmDialog
        open={!!confirmUnpublish}
        onOpenChange={(v) => !v && setConfirmUnpublish(null)}
        title="Ноорог руу буцаах уу?"
        description="Үг олдог дахин ноорог төлөвт орно."
        confirmLabel="Буцаах"
        onConfirm={() => { if (confirmUnpublish) handleUnpublish(confirmUnpublish); }}
      />
      <ConfirmDialog
        open={!!confirmClose}
        onOpenChange={(v) => !v && setConfirmClose(null)}
        title="Хаах уу?"
        description="Хаасны дараа ажилтнууд шинээр эхлүүлж чадахгүй. Одоо тоглож байгаа ажилтнуудын явц (одоо хүртэл олсон үгээр) автоматаар дуусгагдаж, оноо тогтоно (буцаагдахгүй)."
        confirmLabel="Хаах"
        variant="destructive"
        onConfirm={() => { if (confirmClose) handleClose(confirmClose); }}
      />
      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(v) => !v && setConfirmDelete(null)}
        title="Устгах уу?"
        description="Энэ үйлдлийг буцааж болохгүй."
        variant="destructive"
        onConfirm={() => { if (confirmDelete) handleDelete(confirmDelete); }}
      />
    </>
  );
}
