"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { updateAssignment } from "@/server/actions/meetings";
import type { AssignmentDetail } from "@/server/actions/meetings";
import { ModalFrame } from "@/components/shared/ModalFrame";
import { FieldShell } from "@/components/shared/form/FormField";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { updateAssignmentSchema } from "@/lib/validators/meetings";

interface Props {
  assignment: Pick<AssignmentDetail, "id" | "content" | "dueDate">;
}

export function EditAssignmentDialog({ assignment }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  const [content, setContent] = useState(assignment.content);
  const [dueDate, setDueDate] = useState(assignment.dueDate ?? "");
  const [errors, setErrors]   = useState<Record<string, string>>({});

  function handleClose() {
    if (!isPending) setOpen(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});

    // RM-18: same schema as the server action — inline errors without a round trip.
    const values = { content, dueDate };
    const clientErrors = checkFields(updateAssignmentSchema, values);
    if (clientErrors) { setErrors(clientErrors); showClientErrors(clientErrors, e.currentTarget); return; }

    startTransition(async () => {
      const result = await updateAssignment(assignment.id, values);
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success("Үүрэг шинэчлэгдлээ.");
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
        className="inline-flex items-center gap-1.5 rounded-md border border-input px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
      >
        <Pencil className="h-3 w-3" />
        Засах
      </button>

      <ModalFrame
        open={open}
        onClose={handleClose}
        title="Үүрэг засах"
        size="md"
        busy={isPending}
      >
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <FieldShell id="content" label="Үүрэг агуулга" required error={errors.content}>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={4}
              disabled={isPending}
              className={`${inputClass} resize-none`}
            />
          </FieldShell>

          <FieldShell id="dueDate" label={<>Биелүүлэх хугацаа<span className="ml-1.5 text-xs text-muted-foreground">(заавал биш)</span></>} error={errors.dueDate}>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              disabled={isPending}
              className={inputClass}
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
