"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2, AlertTriangle } from "lucide-react";
import { deleteAssignment } from "@/server/actions/meetings";
import { ModalFrame } from "@/components/shared/ModalFrame";

interface Props {
  assignmentId: string;
  /** MEET-004: an assignment with evaluated scores cannot be deleted */
  hasEvaluated?: boolean;
}

export function DeleteAssignmentButton({ assignmentId, hasEvaluated = false }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  function handleConfirm() {
    startTransition(async () => {
      const result = await deleteAssignment(assignmentId);
      if (!result.ok) {
        toast.error(result.error);
        setOpen(false);
        return;
      }
      toast.success("Үүрэг амжилттай устгагдлаа.");
      setOpen(false);
      router.refresh();
    });
  }

  if (hasEvaluated) {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground cursor-not-allowed"
        title="Үнэлэгдсэн оноотой үүргийг устгах боломжгүй"
        aria-disabled="true"
      >
        <Trash2 className="h-3 w-3" />
        Устгах боломжгүй
      </span>
    );
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 px-2.5 py-1.5 text-xs font-medium text-danger-emphasis hover:bg-destructive/10 transition-colors"
      >
        <Trash2 className="h-3 w-3" />
        Устгах
      </button>

      <ModalFrame
        open={open}
        onClose={() => setOpen(false)}
        title="Үүрэг устгах"
        icon={<AlertTriangle className="h-5 w-5" />}
        titleClassName="text-danger-emphasis"
        size="sm"
        busy={isPending}
      >
        <div className="p-6 space-y-3">
          <p className="text-sm text-foreground">
            Энэ үүргийг устгах уу? Үүрэг жагсаалтаас хасагдаж, хариуцагчдад мэдэгдэл очно.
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
      </ModalFrame>
    </>
  );
}
