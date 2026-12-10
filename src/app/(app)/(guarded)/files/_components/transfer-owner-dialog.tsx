"use client";

import { useEffect, useState, useTransition } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X, Loader2, UserCog } from "lucide-react";
import { toast } from "sonner";
import {
  getTransferCandidates,
  transferRepositoryOwnership,
  type TransferCandidate,
} from "@/server/actions/file-repository";

/** FILE-002 / Q-27: файлын сангийн админ (files:admin) хавтас/файлын эзэмшлийг шилжүүлнэ. */
export function TransferOwnerDialog({
  open, onOpenChange, kind, id, name,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "folder" | "file";
  id: string;
  name: string;
}) {
  const [candidates, setCandidates] = useState<TransferCandidate[] | null>(null);
  const [owner, setOwner] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Дуудагч зөвхөн сонгосон үед mount хийдэг тул state анхны утгаараа эхэлнэ.
  useEffect(() => {
    if (!open) return;
    void getTransferCandidates().then((r) => {
      if (r.ok) setCandidates(r.data);
      else setError(r.error);
    });
  }, [open]);

  function handleClose(v: boolean) {
    if (!isPending) onOpenChange(v);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!owner) { setError("Шинэ эзэмшигч сонгоно уу."); return; }
    startTransition(async () => {
      const r = await transferRepositoryOwnership({ kind, id, newOwnerId: owner });
      if (r.ok) {
        toast.success("Эзэмшил шилжлээ.");
        handleClose(false);
      } else setError(r.error);
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 shadow-lg">
          <Dialog.Close disabled={isPending} aria-label="Хаах" className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 disabled:pointer-events-none">
            <X className="h-4 w-4" />
          </Dialog.Close>
          <div className="mb-4 flex items-center gap-2">
            <UserCog className="h-5 w-5 text-primary" />
            <Dialog.Title className="text-base font-semibold">Эзэмшил шилжүүлэх</Dialog.Title>
          </div>
          <Dialog.Description className="mb-3 text-sm text-muted-foreground">
            «{name}» {kind === "folder" ? "хавтас" : "файл"}-ын шинэ эзэмшигчийг сонгоно уу.
          </Dialog.Description>
          <form onSubmit={handleSubmit} className="space-y-3">
            {candidates === null && !error ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Ачаалж байна...
              </div>
            ) : (
              <select
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                aria-label="Шинэ эзэмшигч"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="">— Сонгох —</option>
                {(candidates ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            )}
            {error && <p className="text-xs text-danger-emphasis">{error}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => handleClose(false)} disabled={isPending}
                className="rounded-md border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50">
                Болих
              </button>
              <button type="submit" disabled={isPending || !owner}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
                {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Шилжүүлэх
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
