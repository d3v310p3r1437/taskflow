"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared";
import { deleteTask } from "@/server/actions/tasks";

interface Props {
  taskId: string;
  taskTitle: string;
  canDelete: boolean;
  returnPath?: string;
}

export function DeleteTaskButton({ taskId, taskTitle, canDelete, returnPath = "/tasks" }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();

  if (!canDelete) return null;

  function handleConfirm() {
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deleteTask(taskId);
        if (!result.ok) {
          toast.error(result.error);
          setOpen(false);
          resolve();
          return;
        }
        router.push(returnPath);
        resolve();
      });
    });
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/20"
      >
        <Trash2 className="h-4 w-4" />
        Устгах
      </button>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`"${taskTitle}" даалгаврыг устгах уу?`}
        description="Устгасан даалгаврыг сэргээх боломжгүй."
        onConfirm={handleConfirm}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </>
  );
}
