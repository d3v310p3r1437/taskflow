"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createMeeting } from "@/server/actions/meetings";
import { FieldShell } from "@/components/shared/form/FormField";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { createMeetingSchema } from "@/lib/validators/meetings";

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

    // RM-18: same schema as the server action — inline errors without a round trip.
    const values = { title, meetingDate, meetingNo, note };
    const clientErrors = checkFields(createMeetingSchema, values);
    if (clientErrors) { setErrors(clientErrors); showClientErrors(clientErrors, e.currentTarget); return; }

    startTransition(async () => {
      const result = await createMeeting(values);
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
      <FieldShell id="title" label="Гарчиг" required error={errors.title}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Хурлын нэр"
          disabled={isPending}
          className={inputClass}
        />
      </FieldShell>

      {/* Date */}
      <FieldShell id="meetingDate" label="Огноо" required error={errors.meetingDate}>
        <input
          type="date"
          value={meetingDate}
          onChange={(e) => setDate(e.target.value)}
          disabled={isPending}
          className={inputClass}
        />
      </FieldShell>

      {/* Meeting number */}
      <FieldShell id="meetingNo" label={<>Хурлын дугаар<span className="ml-1.5 text-xs text-muted-foreground">(заавал биш)</span></>} error={errors.meetingNo}>
        <input
          value={meetingNo}
          onChange={(e) => setMeetingNo(e.target.value)}
          placeholder="Жишээ: №2026-06"
          disabled={isPending}
          className={inputClass}
        />
      </FieldShell>

      {/* Note */}
      <FieldShell id="note" label={<>Тэмдэглэл<span className="ml-1.5 text-xs text-muted-foreground">(заавал биш)</span></>} error={errors.note}>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Хурлын тэмдэглэл..."
          rows={3}
          disabled={isPending}
          className={`${inputClass} resize-none`}
        />
      </FieldShell>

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
