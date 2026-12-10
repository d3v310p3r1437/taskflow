"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Trash2, Pin, PinOff } from "lucide-react";
import { archiveAnnouncement, togglePin } from "@/server/actions/announcements";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";

interface Props {
  id:       string;
  isPinned: boolean;
}

export function AnnouncementActions({ id, isPinned }: Props) {
  const router = useRouter();
  const [pinned, setPinned]           = useState(isPinned);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isPending, startTransition]  = useTransition();

  function handleEdit() {
    router.push(`/announcements/${id}/edit`);
  }

  function handleTogglePin() {
    startTransition(async () => {
      const result = await togglePin(id);
      if (!result.ok) { toast.error(result.error); return; }
      setPinned(result.data.isPinned);
      toast.success(result.data.isPinned ? "Зарлал тогтоогдлоо." : "Тогтоолт авагдлаа.");
    });
  }

  async function handleArchiveConfirm() {
    const result = await archiveAnnouncement(id);
    if (!result.ok) { toast.error(result.error); return; }
    toast.success("Зарлал устгагдлаа.");
    router.push("/announcements");
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleTogglePin}
          disabled={isPending}
          title={pinned ? "Тогтоолт авах" : "Дээр тогтоох"}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted disabled:opacity-50 transition-colors"
        >
          {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          {pinned ? "Тогтоолт авах" : "Тогтоох"}
        </button>

        <button
          type="button"
          onClick={handleEdit}
          disabled={isPending}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted disabled:opacity-50 transition-colors"
        >
          <Pencil className="h-3.5 w-3.5" />
          Засах
        </button>

        <button
          type="button"
          onClick={() => setShowConfirm(true)}
          disabled={isPending}
          className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 bg-card px-3 py-1.5 text-xs font-medium text-danger-emphasis hover:bg-destructive/10 disabled:opacity-50 transition-colors"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Устгах
        </button>
      </div>

      <ConfirmDialog
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Зарлал устгах уу?"
        description="Энэ зарлал хэрэглэгчдэд харагдахгүй болно. Уг үйлдлийг буцааж болохгүй."
        variant="destructive"
        confirmLabel="Тийм, устга"
        cancelLabel="Болих"
        onConfirm={handleArchiveConfirm}
      />
    </>
  );
}
