"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2, AlertTriangle, X } from "lucide-react";
import { deleteMeeting } from "@/server/actions/meetings";

interface Props {
  meetingId: string;
  hasEvaluated: boolean;
}

export function DeleteMeetingButton({ meetingId, hasEvaluated }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  function handleConfirm() {
    startTransition(async () => {
      const result = await deleteMeeting(meetingId);
      if (!result.ok) {
        toast.error(result.error);
        setOpen(false);
        return;
      }
      toast.success("Хурал амжилттай устгагдлаа.");
      router.push("/meetings");
    });
  }

  // MEET-004 / Q-45: a meeting with evaluated scores cannot be deleted (the server refuses too)
  if (hasEvaluated) {
    return (
      <span
        className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground cursor-not-allowed"
        title="Үнэлэгдсэн оноотой хурлыг устгах боломжгүй"
        aria-disabled="true"
      >
        <Trash2 className="h-4 w-4" />
        Устгах боломжгүй
      </span>
    );
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg border border-destructive/30 px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors"
      >
        <Trash2 className="h-4 w-4" />
        Устгах
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => { if (!isPending) setOpen(false); }}
          />
          <div className="relative z-10 w-full max-w-sm rounded-xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" />
                <h2 className="text-base font-semibold">Хурал устгах</h2>
              </div>
              <button
                onClick={() => { if (!isPending) setOpen(false); }}
                className="rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-3">
              <p className="text-sm text-foreground">
                Энэ хурлыг устгах уу? Хурал болон түүний үүргүүд жагсаалтаас хасагдаж, хариуцагчдад мэдэгдэл очно.
              </p>
              <p className="text-xs text-muted-foreground">
                Бичлэг түүхэнд хадгалагдана, гэхдээ системээс сэргээх боломжгүй.
              </p>
            </div>

            <div className="flex justify-end gap-3 border-t border-border px-6 py-4">
              <button
                type="button"
                onClick={() => { if (!isPending) setOpen(false); }}
                disabled={isPending}
                className="rounded-lg border border-input px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                Болих
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={isPending}
                className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground shadow-sm hover:bg-destructive/90 transition-colors disabled:opacity-50"
              >
                {isPending ? "Устгаж байна..." : "Тийм, устгах"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
