"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PenLine, X } from "lucide-react";
import { writeFulfillment } from "@/server/actions/meetings";

interface Props {
  targetId: string;
  currentText: string | null;
  isReEdit?: boolean;
}

export function FulfillmentDialog({ targetId, currentText, isReEdit = false }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(currentText ?? "");
  const [error, setError] = useState<string | null>(null);

  function handleOpen() {
    setText(currentText ?? "");
    setError(null);
    setOpen(true);
  }

  function handleClose() {
    if (!isPending) setOpen(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await writeFulfillment(targetId, { text });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Биелэлт хадгалагдлаа.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <button
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
      >
        <PenLine className="h-3.5 w-3.5" />
        {currentText ? "Биелэлт засах" : "Биелэлт бичих"}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={handleClose} />
          <div className="relative z-10 w-full max-w-lg rounded-xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="text-base font-semibold text-foreground">Биелэлт бичих</h2>
              <button onClick={handleClose} disabled={isPending} className="rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {isReEdit && (
                <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-800 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-300">
                  Анхааруулга: Биелэлт засагдвал одоогийн үнэлгээ хүчингүй болж, дахин үнэлэгдэхийг хүлээнэ.
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  Биелэлтийн тайлбар <span className="text-destructive">*</span>
                </label>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={6}
                  disabled={isPending}
                  placeholder="Үүргийн биелэлтийн дэлгэрэнгүй тайлбар бичнэ үү..."
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50 resize-none"
                />
                {error && <p className="text-xs text-destructive">{error}</p>}
              </div>
              <div className="flex justify-end gap-3 pt-1 border-t border-border">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isPending}
                  className="rounded-lg border border-input px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
                >
                  Болих
                </button>
                <button
                  type="submit"
                  disabled={isPending || !text.trim()}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {isPending ? "Хадгалж байна..." : "Хадгалах"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
