"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createMeeting } from "@/server/actions/meetings";

/** PC-14: rendered inside NewMeetingDialog on /meetings (old /meetings/new → /meetings?new=1). */
export function NewMeetingForm({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [title, setTitle]         = useState("");
  const [meetingDate, setDate]    = useState("");
  const [meetingNo, setMeetingNo] = useState("");
  const [note, setNote]           = useState("");
  const [errors, setErrors]       = useState<Record<string, string>>({});

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});

    startTransition(async () => {
      const result = await createMeeting({ title, meetingDate, meetingNo, note });
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success("Хурал амжилттай үүслээ.");
      router.push(`/meetings/${result.data.id}`);
    });
  }

  const inputClass =
    "w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50";

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Title */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">
          Гарчиг <span className="text-destructive">*</span>
        </label>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Хурлын нэр"
          disabled={isPending}
          className={inputClass}
        />
        {errors.title && <p className="text-xs text-destructive">{errors.title}</p>}
      </div>

      {/* Date */}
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

      {/* Meeting number */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">
          Хурлын дугаар
          <span className="ml-1.5 text-xs text-muted-foreground">(заавал биш)</span>
        </label>
        <input
          value={meetingNo}
          onChange={(e) => setMeetingNo(e.target.value)}
          placeholder="Жишээ: №2026-06"
          disabled={isPending}
          className={inputClass}
        />
        {errors.meetingNo && (
          <p className="text-xs text-destructive">{errors.meetingNo}</p>
        )}
      </div>

      {/* Note */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">
          Тэмдэглэл
          <span className="ml-1.5 text-xs text-muted-foreground">(заавал биш)</span>
        </label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Хурлын тэмдэглэл..."
          rows={3}
          disabled={isPending}
          className={`${inputClass} resize-none`}
        />
      </div>

      {/* Actions */}
      <div className="flex justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={onCancel}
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
          {isPending ? "Хадгалж байна..." : "Хурал үүсгэх"}
        </button>
      </div>
    </form>
  );
}
