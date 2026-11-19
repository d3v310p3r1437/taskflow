"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { setLeaveGapMonths } from "@/server/actions/leave-rules";

/** Q-41: organization-wide minimum gap between two annual leaves (0 = off, the default). */
export function LeaveGapSetting({ months, canEdit }: { months: number; canEdit: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(String(months));
  const [isPending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await setLeaveGapMonths({ months: value });
      if (result.ok) {
        toast.success("Тохиргоо хадгалагдлаа.");
        router.refresh();
      } else {
        toast.error(result.fieldErrors?.months ?? result.error);
      }
    });
  }

  return (
    <section aria-labelledby="leave-gap-title" className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <h2 id="leave-gap-title" className="text-sm font-semibold text-foreground">Ээлжийн амралт хоорондын доод зай</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Өмнөх ээлжийн амралт дууссанаас хойш шинэ амралт эхлэхэд шаардах хугацаа. Хуульд заагаагүй тул анхдагчаар идэвхгүй.
        Эрх нь ажилд орсноос 6 сарын дараа үүснэ (ХТХ 99.2).
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor="leave-gap-months" className="sr-only">Доод зай (сар)</label>
        <select
          id="leave-gap-months"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={!canEdit || isPending}
          className="h-9 rounded-lg border border-input bg-background px-3 text-sm disabled:opacity-60"
        >
          <option value="0">Идэвхгүй</option>
          {[1, 2, 3, 4, 5, 6, 9, 12].map((n) => (
            <option key={n} value={n}>{n} сар</option>
          ))}
        </select>
        {canEdit ? (
          <button
            type="button"
            onClick={save}
            disabled={isPending || value === String(months)}
            className="flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Хадгалах
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">Байгууллагын түвшний эрхтэй хэрэглэгч өөрчилнө.</span>
        )}
      </div>
    </section>
  );
}
