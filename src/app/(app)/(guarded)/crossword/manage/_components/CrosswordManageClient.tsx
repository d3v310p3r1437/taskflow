"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, Globe, Lock, Ban, Unlock, Trash2 } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataCardField } from "@/components/shared";
import { publishCrossword, unpublishCrossword, closeCrossword, reopenCrossword, deleteCrossword } from "@/server/actions/crossword";
import type { CrosswordListItem } from "@/server/actions/crossword";
import { CROSSWORD_STATUS_LABELS } from "@/db/schema/crossword";
import { normalizeCrosswordStatus, CROSSWORD_STATUS_VARIANT } from "@/lib/crossword/status";
import { formatDate } from "@/lib/utils/format";

interface Props {
  crosswords: CrosswordListItem[];
}

function renderStatusBadge(c: CrosswordListItem) {
  return (
    <StatusBadge
      variant={CROSSWORD_STATUS_VARIANT[normalizeCrosswordStatus(c.status)]}
      label={CROSSWORD_STATUS_LABELS[normalizeCrosswordStatus(c.status)]}
      dot
    />
  );
}

export function CrosswordManageClient({ crosswords }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmPublish, setConfirmPublish] = useState<string | null>(null);
  const [confirmUnpublish, setConfirmUnpublish] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  function refresh() { router.refresh(); }

  function handlePublish(id: string) {
    start(async () => {
      const res = await publishCrossword(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Нийтлэгдлээ.");
      setConfirmPublish(null);
      refresh();
    });
  }

  function handleUnpublish(id: string) {
    start(async () => {
      const res = await unpublishCrossword(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Ноорог руу буцлаа.");
      setConfirmUnpublish(null);
      refresh();
    });
  }

  function handleDelete(id: string) {
    start(async () => {
      const res = await deleteCrossword(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Устгагдлаа.");
      setConfirmDelete(null);
      refresh();
    });
  }

  function handleClose(id: string) {
    start(async () => {
      const res = await closeCrossword(id);
      if (!res.ok) { toast.error(res.error); return; }
      const { autoFinishedCount, skippedCount } = res.data;
      const parts: string[] = ["Хаагдлаа."];
      if (autoFinishedCount > 0) parts.push(`${autoFinishedCount} хэрэглэгчийн явц автоматаар дуусгагдлаа.`);
      if (skippedCount > 0) parts.push(`${skippedCount} оролдлого хадгалсан хариултгүй тул дуусгагдаагүй (тухайн хэрэглэгч өөрөө илгээх боломжтой хэвээр).`);
      toast.success(parts.join(" "));
      setConfirmClose(null);
      refresh();
    });
  }

  function handleReopen(id: string) {
    start(async () => {
      const res = await reopenCrossword(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Дахин нээгдлээ.");
      refresh();
    });
  }

  function renderActions(c: CrosswordListItem) {
    return (
      <>
        <Link
          href={`/crossword/manage/${c.id}`}
          className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          title="Дэлгэрэнгүй"
        >
          <Eye className="h-4 w-4" />
        </Link>
        {c.status === "draft" && (
          <button
            onClick={() => setConfirmPublish(c.id)}
            disabled={isPending}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-success transition-colors"
            title="Нийтлэх"
          >
            <Globe className="h-4 w-4" />
          </button>
        )}
        {c.status === "published" && (
          <>
            <button
              onClick={() => setConfirmUnpublish(c.id)}
              disabled={isPending}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-warning transition-colors"
              title="Ноорог руу буцаах"
            >
              <Lock className="h-4 w-4" />
            </button>
            <button
              onClick={() => setConfirmClose(c.id)}
              disabled={isPending}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive transition-colors"
              title="Хаах"
            >
              <Ban className="h-4 w-4" />
            </button>
          </>
        )}
        {c.status === "closed" && (
          <button
            onClick={() => handleReopen(c.id)}
            disabled={isPending}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-success transition-colors"
            title="Дахин нээх"
          >
            <Unlock className="h-4 w-4" />
          </button>
        )}
        {c.status === "draft" && (
          <button
            onClick={() => setConfirmDelete(c.id)}
            disabled={isPending}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive transition-colors"
            title="Устгах"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </>
    );
  }

  if (crosswords.length === 0) {
    return (
      <EmptyState
        title="Үгийн сүлжээ байхгүй байна"
        description="Шинэ үгийн сүлжээ үүсгэж эхэлнэ үү."
      />
    );
  }

  return (
    <>
      {/* Mobile: карт хэлбэр (<md) */}
      <div className="flex flex-col gap-3 md:hidden">
        {crosswords.map((c) => (
          <div
            key={c.id}
            className="rounded-xl border border-border bg-card p-4"
            style={{ boxShadow: "var(--shadow-sm)" }}
          >
            <Link
              href={`/crossword/manage/${c.id}`}
              className="font-semibold text-foreground hover:text-primary transition-colors"
            >
              {c.title}
            </Link>
            <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(c.createdAt)}</p>
            <div className="mt-3 border-t border-border pt-1">
              <DataCardField label="Хэмжээ">{c.gridRows} × {c.gridCols}</DataCardField>
              <DataCardField label="Байрласан үг">{c.placedCount} / {c.totalCount}</DataCardField>
              <DataCardField label="Төлөв">{renderStatusBadge(c)}</DataCardField>
            </div>
            <div className="mt-2 flex flex-wrap justify-end gap-1.5 border-t border-border pt-2">
              {renderActions(c)}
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
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Хэмжээ</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Байрласан үг</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Төлөв</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">Үйлдэл</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {crosswords.map((c) => (
              <tr key={c.id} className="hover:bg-muted/20 transition-colors">
                <td className="px-4 py-3 max-w-xs">
                  <Link href={`/crossword/manage/${c.id}`} className="font-medium text-foreground hover:text-primary transition-colors">
                    {c.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(c.createdAt)}</p>
                </td>
                <td className="px-4 py-3 text-center text-muted-foreground">{c.gridRows} × {c.gridCols}</td>
                <td className="px-4 py-3 text-center text-muted-foreground">{c.placedCount} / {c.totalCount}</td>
                <td className="px-4 py-3 text-center">{renderStatusBadge(c)}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1.5">
                    {renderActions(c)}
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
        description="Нийтлэгдсэний дараа тоглох боломжтой болно."
        confirmLabel="Нийтлэх"
        onConfirm={() => { if (confirmPublish) handlePublish(confirmPublish); }}
      />
      <ConfirmDialog
        open={!!confirmUnpublish}
        onOpenChange={(v) => !v && setConfirmUnpublish(null)}
        title="Ноорог руу буцаах уу?"
        description="Үгийн сүлжээ дахин ноорог төлөвт орно."
        confirmLabel="Буцаах"
        onConfirm={() => { if (confirmUnpublish) handleUnpublish(confirmUnpublish); }}
      />
      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(v) => !v && setConfirmDelete(null)}
        title="Устгах уу?"
        description="Энэ үйлдлийг буцааж болохгүй."
        variant="destructive"
        onConfirm={() => { if (confirmDelete) handleDelete(confirmDelete); }}
      />
      <ConfirmDialog
        open={!!confirmClose}
        onOpenChange={(v) => !v && setConfirmClose(null)}
        title="Хаах уу?"
        description="Хаасны дараа ажилтнууд шинээр эхлүүлж чадахгүй. Одоо тоглож байгаа ажилтнуудаас хариулт хадгалсан оролдлогууд автоматаар дуусгагдаж, хамгийн сүүлд хадгалагдсан хариултаар оноо тогтоно (буцаагдахгүй) — огт хадгалаагүй оролдлого дуусгагдахгүй, тухайн хэрэглэгч өөрөө илгээх боломжтой хэвээр үлдэнэ."
        confirmLabel="Хаах"
        variant="destructive"
        onConfirm={() => { if (confirmClose) handleClose(confirmClose); }}
      />
    </>
  );
}
