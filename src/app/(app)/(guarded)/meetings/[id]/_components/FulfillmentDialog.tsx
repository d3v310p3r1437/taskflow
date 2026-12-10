"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PenLine } from "lucide-react";
import { writeFulfillment } from "@/server/actions/meetings";
import { ModalFrame } from "@/components/shared/ModalFrame";
import { FieldShell } from "@/components/shared/form/FormField";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { writeFulfillmentSchema } from "@/lib/validators/meetings";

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
    // RM-18: same schema as the server action — inline errors without a round trip.
    const values = { text };
    const clientErrors = checkFields(writeFulfillmentSchema, values);
    if (clientErrors) { setError(clientErrors.text ?? Object.values(clientErrors)[0]); showClientErrors(clientErrors, e.currentTarget); return; }

    startTransition(async () => {
      const result = await writeFulfillment(targetId, values);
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

      <ModalFrame
        open={open}
        onClose={handleClose}
        title="Биелэлт бичих"
        size="lg"
        busy={isPending}
      >
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {isReEdit && (
            <div className="rounded-md bg-warning-subtle border border-warning/30 px-3 py-2.5 text-xs text-warning-emphasis">
              Анхааруулга: Биелэлт засагдвал одоогийн үнэлгээ хүчингүй болж, дахин үнэлэгдэхийг хүлээнэ.
            </div>
          )}
          <FieldShell id="text" label="Биелэлтийн тайлбар" required error={error ?? undefined}>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={6}
              disabled={isPending}
              placeholder="Үүргийн биелэлтийн дэлгэрэнгүй тайлбар бичнэ үү..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50 resize-none"
            />
          </FieldShell>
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
      </ModalFrame>
    </>
  );
}
