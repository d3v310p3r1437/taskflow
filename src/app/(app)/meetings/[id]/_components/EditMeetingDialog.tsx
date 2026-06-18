"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, X } from "lucide-react";
import { updateMeeting } from "@/server/actions/meetings";
import type { MeetingDetail } from "@/server/actions/meetings";

interface Props {
  meeting: Pick<MeetingDetail, "id" | "title" | "meetingDate" | "meetingNo" | "note">;
}

export function EditMeetingDialog({ meeting }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  const [title, setTitle]         = useState(meeting.title);
  const [meetingDate, setDate]    = useState(meeting.meetingDate);
  const [meetingNo, setMeetingNo] = useState(meeting.meetingNo ?? "");
  const [note, setNote]           = useState(meeting.note ?? "");
  const [errors, setErrors]       = useState<Record<string, string>>({});

  function handleClose() {
    if (!isPending) setOpen(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});

    startTransition(async () => {
      const result = await updateMeeting(meeting.id, {
        title, meetingDate, meetingNo, note,
      });
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success("Хурал амжилттай шинэчлэгдлээ.");
      setOpen(false);
      router.refresh();
    });
  }

  const inputClass =
    "w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50";

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg border border-input px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
      >
        <Pencil className="h-4 w-4" />
        Засах
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={handleClose}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="text-base font-semibold text-foreground">Хурал засах</h2>
              <button
                onClick={handleClose}
                disabled={isPending}
                className="rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  Гарчиг <span className="text-destructive">*</span>
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={isPending}
                  className={inputClass}
                />
                {errors.title && (
                  <p className="text-xs text-destructive">{errors.title}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  Огноо <span className="text-destructive">*</span>
                </label>
                <input
                  type="date"
                  value={meetingDate}
                  onChange={(e) => setDate(e.target.value)}
                  disabled={isPending}
                  className={inputClass}
                />
                {errors.meetingDate && (
                  <p className="text-xs text-destructive">{errors.meetingDate}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Дугаар</label>
                <input
                  value={meetingNo}
                  onChange={(e) => setMeetingNo(e.target.value)}
                  disabled={isPending}
                  placeholder="№2026-06"
                  className={inputClass}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Тэмдэглэл</label>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  disabled={isPending}
                  className={`${inputClass} resize-none`}
                />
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
                  disabled={isPending}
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
