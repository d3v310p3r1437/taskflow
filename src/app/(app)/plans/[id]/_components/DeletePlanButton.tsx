"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/shared";
import { useHasPermission } from "@/components/providers/permissions-provider";
import { deletePlan } from "@/server/actions/plans";

interface Props {
  planId: string;
  planTitle: string;
}

export function DeletePlanButton({ planId, planTitle }: Props) {
  const router = useRouter();
  const canDelete = useHasPermission("plans:delete");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (!canDelete) return null;

  function handleConfirm() {
    setError(null);
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deletePlan(planId);
        if (!result.ok) {
          setError(result.error);
          resolve();
          return;
        }
        router.push("/plans");
        resolve();
      });
    });
  }

  return (
    <>
      <button
        onClick={() => { setError(null); setOpen(true); }}
        className="inline-flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/20"
      >
        <Trash2 className="h-4 w-4" />
        Устгах
      </button>

      <ConfirmDialog
        open={open}
        onOpenChange={(o) => { if (!o) { setOpen(false); setError(null); } }}
        title={`"${planTitle}" төлөвлөгөөг устгах уу?`}
        description={error ?? "Устгасан төлөвлөгөөг сэргээх боломжгүй."}
        onConfirm={handleConfirm}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </>
  );
}
