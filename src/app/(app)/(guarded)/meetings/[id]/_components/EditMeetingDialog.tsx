"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { updateMeeting } from "@/server/actions/meetings";
import type { MeetingDetail } from "@/server/actions/meetings";
import { ModalFrame } from "@/components/shared/ModalFrame";
import { FieldShell } from "@/components/shared/form/FormField";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { updateMeetingSchema } from "@/lib/validators/meetings";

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

    // RM-18: same schema as the server action — inline errors without a round trip.
    const values = { title, meetingDate, meetingNo, note };
    const clientErrors = checkFields(updateMeetingSchema, values);
    if (clientErrors) { setErrors(clientErrors); showClientErrors(clientErrors, e.currentTarget); return; }

    startTransition(async () => {
      const result = await updateMeeting(meeting.id, values);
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

      <ModalFrame
        open={open}
        onClose={handleClose}
        title="Хурал засах"
        size="md"
        busy={isPending}
      >
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <FieldShell id="title" label="Гарчиг" required error={errors.title}>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isPending}
              className={inputClass}
            />
          </FieldShell>

          <FieldShell id="meetingDate" label="Огноо" required error={errors.meetingDate}>
            <input
              type="date"
              value={meetingDate}
              onChange={(e) => setDate(e.target.value)}
              disabled={isPending}
              className={inputClass}
            />
          </FieldShell>

          <FieldShell id="meetingNo" label="Дугаар" error={errors.meetingNo}>
            <input
              value={meetingNo}
              onChange={(e) => setMeetingNo(e.target.value)}
              disabled={isPending}
              placeholder="№2026-06"
              className={inputClass}
            />
          </FieldShell>

          <FieldShell id="note" label="Тэмдэглэл" error={errors.note}>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              disabled={isPending}
              className={`${inputClass} resize-none`}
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
              disabled={isPending}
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
