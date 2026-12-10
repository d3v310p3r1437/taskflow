"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { deleteQuestion } from "@/server/actions/quiz-questions";

interface Props {
  id:   string;
  text: string;
}

export function DeleteQuestionButton({ id, text }: Props) {
  const [showConfirm, setShowConfirm] = useState(false);
  const [isPending, startTransition]  = useTransition();

  return (
    <>
      <button
        onClick={() => setShowConfirm(true)}
        disabled={isPending}
        className="rounded p-1.5 text-muted-foreground hover:text-danger-emphasis hover:bg-destructive/10 transition-colors disabled:opacity-50"
        title="Устгах"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>

      <ConfirmDialog
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Асуулт устгах уу?"
        description={`"${text.slice(0, 80)}" — энэ асуулт болон бүх хариулт устгагдана.`}
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={async () => {
          const res = await deleteQuestion(id);
          if (!res.ok) { toast.error(res.error); return; }
          toast.success("Устгагдлаа.");
          setShowConfirm(false);
        }}
      />
    </>
  );
}
