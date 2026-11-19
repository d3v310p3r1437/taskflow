"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock, X } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared";
import { cancelChangeRequest, type PendingRequestRef } from "@/server/actions/employee-change-requests";
import { formatDateTime } from "@/lib/utils/format";

const ENTITY_LABELS: Record<string, string> = {
  profile:  "Холбоо / хаяг",
  language: "Хэл",
  family:   "Гэр бүл, садан",
  military: "Цэргийн алба",
  award:    "Шагнал",
  work:     "Бүтээл",
  children: "Хүүхдийн мэдээлэл",
};
const ACTION_LABELS: Record<string, string> = { add: "нэмэх", update: "засах", delete: "устгах" };

/** Q-46(1): the employee sees their pending change requests and may cancel them. */
export function MyPendingRequests({ requests }: { requests: PendingRequestRef[] }) {
  const router = useRouter();
  const [target, setTarget] = useState<PendingRequestRef | null>(null);
  const [, startTransition] = useTransition();

  if (requests.length === 0) return null;

  async function confirmCancel() {
    if (!target) return;
    const id = target.id;
    const result = await cancelChangeRequest(id).catch(() => ({ ok: false as const, error: "Алдаа гарлаа. Дахин оролдоно уу." }));
    if (result.ok) {
      toast.success("Хүсэлт цуцлагдлаа.");
      startTransition(() => router.refresh());
    } else {
      toast.error(result.error);
    }
  }

  return (
    <section aria-labelledby="my-pending-requests" className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <h2 id="my-pending-requests" className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Clock className="h-4 w-4 text-muted-foreground" />
        ХН-д хүлээгдэж буй хүсэлт ({requests.length})
      </h2>
      <ul className="mt-3 divide-y divide-border">
        {requests.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="text-sm text-foreground">
                {ENTITY_LABELS[r.entityType] ?? r.entityType} — {ACTION_LABELS[r.action] ?? r.action}
              </p>
              <p className="text-xs text-muted-foreground">Илгээсэн: {formatDateTime(r.createdAt)}</p>
            </div>
            <button
              type="button"
              onClick={() => setTarget(r)}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              Цуцлах
            </button>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(v) => { if (!v) setTarget(null); }}
        title="Хүсэлт цуцлах уу?"
        description="Цуцалсан хүсэлтийг ХН шийдвэрлэхгүй. Шаардлагатай бол дахин илгээж болно."
        confirmLabel="Цуцлах"
        cancelLabel="Буцах"
        variant="destructive"
        onConfirm={confirmCancel}
      />
    </section>
  );
}
