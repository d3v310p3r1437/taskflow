"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared";
import { unlockUser } from "@/server/actions/users";
import { formatDateTime } from "@/lib/utils/format";

interface Props {
  userId: string;
  userName: string;
  lockedUntil: string;
}

/** D-26: shown while a user is locked out after repeated wrong passwords. */
export function LockoutSection({ userId, userName, lockedUntil }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);

  function handleUnlock() {
    startTransition(async () => {
      const result = await unlockUser(userId);
      setConfirmOpen(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Түгжээ тайлагдлаа.");
      router.refresh();
    });
  }

  return (
    <section className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          <div>
            <p className="text-sm font-medium text-foreground">Нэвтрэлт түр түгжигдсэн</p>
            <p className="text-sm text-muted-foreground">
              Олон удаа буруу нууц үг оруулсан тул {formatDateTime(lockedUntil).slice(0, 16)} хүртэл нэвтэрч чадахгүй.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          disabled={isPending}
          className="rounded-md border border-input bg-background px-3 py-1.5 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          Түгжээ тайлах
        </button>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Түгжээ тайлах уу?"
        description={`${userName} дахин нэвтрэх боломжтой болно. Хэрэв нууц үгийг өөр хүн таах гэж оролдсон байж болзошгүй бол нууц үгийг нь шинэчлэхийг бодолцоорой.`}
        confirmLabel="Тайлах"
        onConfirm={handleUnlock}
      />
    </section>
  );
}
