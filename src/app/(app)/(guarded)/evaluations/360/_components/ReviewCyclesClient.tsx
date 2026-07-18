"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Check, X, Loader2, Users, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createReviewCycle } from "@/server/actions/review-cycles";
import type { ReviewCycleListItem } from "@/server/actions/review-cycles";
import { REVIEW_CYCLE_STATUS_LABELS, REVIEW_MIN_RESPONSES_DEFAULT, type ReviewCycleStatus } from "@/db/schema/review360";
import { formatDate } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

interface Props {
  initialCycles: ReviewCycleListItem[];
}

const STATUS_STYLE: Record<ReviewCycleStatus, string> = {
  draft:  "bg-muted text-muted-foreground",
  active: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400",
  closed: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400",
};

interface FormState {
  title:        string;
  periodStart:  string;
  periodEnd:    string;
  minResponses: string;
}

const EMPTY_FORM: FormState = {
  title: "", periodStart: "", periodEnd: "", minResponses: String(REVIEW_MIN_RESPONSES_DEFAULT),
};

export function ReviewCyclesClient({ initialCycles }: Props) {
  const router = useRouter();
  const [cycles,   setCycles]   = useState<ReviewCycleListItem[]>(initialCycles);
  const [showForm, setShowForm] = useState(false);
  const [form,     setForm]     = useState<FormState>(EMPTY_FORM);
  const [isPending, startTransition] = useTransition();

  function handleSubmit() {
    if (!form.title.trim())   { toast.error("Гарчиг оруулна уу."); return; }
    if (!form.periodStart)    { toast.error("Эхлэх огноо оруулна уу."); return; }
    if (!form.periodEnd)      { toast.error("Дуусах огноо оруулна уу."); return; }

    startTransition(async () => {
      const result = await createReviewCycle({
        title:        form.title.trim(),
        periodStart:  form.periodStart,
        periodEnd:    form.periodEnd,
        minResponses: form.minResponses,
      });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("360° мөчлөг үүслээ.");
      router.push(`/evaluations/360/${result.data.id}`);
    });
  }

  return (
    <div className="space-y-4">
      {/* Create form */}
      {showForm && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <p className="text-sm font-semibold">Шинэ 360° мөчлөг</p>
          <div className="space-y-1">
            <Label htmlFor="cyc-title" className="text-xs">Гарчиг *</Label>
            <Input
              id="cyc-title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="2026 оны хагас жилийн 360° үнэлгээ"
              maxLength={500}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="cyc-start" className="text-xs">Эхлэх огноо *</Label>
              <Input id="cyc-start" type="date" value={form.periodStart} onChange={(e) => setForm((f) => ({ ...f, periodStart: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cyc-end" className="text-xs">Дуусах огноо *</Label>
              <Input id="cyc-end" type="date" value={form.periodEnd} onChange={(e) => setForm((f) => ({ ...f, periodEnd: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cyc-min" className="text-xs">Нэр хамгаалах босго</Label>
              <Input id="cyc-min" type="number" min={1} max={50} value={form.minResponses} onChange={(e) => setForm((f) => ({ ...f, minResponses: e.target.value }))} />
              <p className="text-[11px] text-muted-foreground">Тайланд задлах хамгийн бага хариултын тоо (нэр хамгаална).</p>
            </div>
          </div>
          <div className="flex gap-2 justify-end pt-1">
            <Button variant="outline" size="sm" onClick={() => { setShowForm(false); setForm(EMPTY_FORM); }} disabled={isPending}>
              <X className="h-3.5 w-3.5 mr-1" /> Болих
            </Button>
            <Button size="sm" onClick={handleSubmit} disabled={isPending}>
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Check className="h-3.5 w-3.5 mr-1" />}
              Үүсгэх
            </Button>
          </div>
        </div>
      )}

      {/* List */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <p className="text-sm font-medium text-muted-foreground">{cycles.length} мөчлөг</p>
          {!showForm && (
            <Button size="sm" onClick={() => setShowForm(true)} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Мөчлөг үүсгэх
            </Button>
          )}
        </div>

        {cycles.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            Одоогоор 360° мөчлөг байхгүй байна.
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {cycles.map((c) => (
              <li key={c.id}>
                <Link href={`/evaluations/360/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium leading-tight truncate">{c.title}</p>
                      <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium shrink-0", STATUS_STYLE[c.status])}>
                        {REVIEW_CYCLE_STATUS_LABELS[c.status]}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {formatDate(c.periodStart)} – {formatDate(c.periodEnd)}
                    </p>
                  </div>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                    <Users className="h-3.5 w-3.5" /> {c.subjectCount} ажилтан · {c.reviewerCount} үнэлэгч
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
