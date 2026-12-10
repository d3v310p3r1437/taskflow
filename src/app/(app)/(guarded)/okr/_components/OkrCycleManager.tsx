"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2, Play, Lock, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { StatusBadge, EmptyState, DataCardField } from "@/components/shared";
import {
  OKR_PERIOD_TYPE, OKR_PERIOD_TYPE_LABELS, OKR_CYCLE_STATUS_LABELS, type OkrCycleStatus, type OkrPeriodType,
} from "@/db/schema/okr";
import { createOkrCycle, activateOkrCycle, closeOkrCycle, reopenOkrCycle } from "@/server/actions/okr";
import { formatDate } from "@/lib/utils/format";

type Cycle = { id: string; title: string; periodType: string; periodStart: string; periodEnd: string; status: OkrCycleStatus };

const STATUS_VARIANT: Record<OkrCycleStatus, "neutral" | "success" | "info"> = {
  draft: "neutral", active: "success", closed: "info",
};

export function OkrCycleManager({ cycles }: { cycles: Cycle[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTr] = useTransition();

  const [reopenId, setReopenId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  // OKR-001: the server refuses invalid transitions (e.g. a second active cycle) — show why
  function transition(fn: () => Promise<{ ok: boolean; error?: string }>, onDone?: () => void) {
    startTr(async () => {
      const r = await fn();
      if (!r.ok) { toast.error(r.error ?? "Алдаа гарлаа."); return; }
      onDone?.();
      router.refresh();
    });
  }

  // Мөчлөгийн үйлдэл — хүснэгт ба картад ижил.
  function renderCycleActions(c: Cycle) {
    if (c.status === "draft") {
      return (
        <Button size="sm" variant="outline" disabled={isPending} onClick={() => transition(() => activateOkrCycle(c.id))}>
          <Play className="h-3.5 w-3.5 mr-1" /> Идэвхжүүлэх
        </Button>
      );
    }
    if (c.status === "active") {
      return (
        <Button size="sm" variant="outline" disabled={isPending} onClick={() => transition(() => closeOkrCycle(c.id))}>
          <Lock className="h-3.5 w-3.5 mr-1" /> Хаах
        </Button>
      );
    }
    return (
      <Button size="sm" variant="ghost" disabled={isPending} onClick={() => { setReason(""); setReopenId(c.id); }}>
        <RotateCcw className="h-3.5 w-3.5 mr-1" /> Дахин нээх
      </Button>
    );
  }

  return (
    <div className="space-y-3">
      <Dialog open={reopenId !== null} onOpenChange={(v) => !v && setReopenId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Хаагдсан мөчлөгийг дахин нээх</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <p className="text-sm text-muted-foreground">
              Мөчлөг идэвхтэй болж, зорилго, ахицыг дахин засах боломжтой болно. Өөр идэвхтэй мөчлөг байвал нээгдэхгүй. Шалтгаан бүртгэгдэнэ.
            </p>
            <Label htmlFor="okr-reopen-reason">Шалтгаан</Label>
            <Textarea id="okr-reopen-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={1000} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReopenId(null)} disabled={isPending}>Болих</Button>
            <Button
              disabled={isPending || !reason.trim()}
              onClick={() => reopenId && transition(() => reopenOkrCycle(reopenId, { reason }), () => setReopenId(null))}
            >
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Дахин нээх"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Мөчлөгүүд</h2>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4 mr-2" /> Мөчлөг үүсгэх
        </Button>
      </div>

      {cycles.length === 0 ? (
        <EmptyState title="Мөчлөг алга" description="Эхний OKR мөчлөгөө үүсгэнэ үү." />
      ) : (
        <>
          {/* Mobile: карт (<md) */}
          <div className="md:hidden divide-y divide-border rounded-xl border border-border">
            {cycles.map((c) => {
              const actions = renderCycleActions(c);
              return (
                <div key={c.id} className="p-4">
                  <p className="text-sm font-semibold text-foreground">{c.title}</p>
                  <div className="mt-2 border-t border-border pt-1">
                    <DataCardField label="Төрөл">{OKR_PERIOD_TYPE_LABELS[c.periodType as OkrPeriodType]}</DataCardField>
                    <DataCardField label="Хугацаа">{formatDate(c.periodStart)} — {formatDate(c.periodEnd)}</DataCardField>
                    <DataCardField label="Төлөв">
                      <StatusBadge variant={STATUS_VARIANT[c.status]} label={OKR_CYCLE_STATUS_LABELS[c.status]} />
                    </DataCardField>
                  </div>
                  {actions && (
                    <div className="mt-2 flex justify-end border-t border-border pt-2">{actions}</div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Хүснэгт (md-с дээш) */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr className="text-left">
                  <th className="px-4 py-2 font-medium">Нэр</th>
                  <th className="px-4 py-2 font-medium">Төрөл</th>
                  <th className="px-4 py-2 font-medium">Хугацаа</th>
                  <th className="px-4 py-2 font-medium">Төлөв</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {cycles.map((c) => (
                  <tr key={c.id} className="border-t border-border">
                    <td className="px-4 py-2 font-medium text-foreground">{c.title}</td>
                    <td className="px-4 py-2 text-muted-foreground">{OKR_PERIOD_TYPE_LABELS[c.periodType as OkrPeriodType]}</td>
                    <td className="px-4 py-2 text-muted-foreground">{formatDate(c.periodStart)} — {formatDate(c.periodEnd)}</td>
                    <td className="px-4 py-2"><StatusBadge variant={STATUS_VARIANT[c.status]} label={OKR_CYCLE_STATUS_LABELS[c.status]} /></td>
                    <td className="px-4 py-2 text-right">{renderCycleActions(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {open && <CycleDialog onClose={() => setOpen(false)} onSaved={() => { setOpen(false); router.refresh(); }} />}
    </div>
  );
}

function CycleDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [isPending, startTr] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  const [title, setTitle]       = useState("");
  const [periodType, setType]   = useState<OkrPeriodType>("quarter");
  const [start, setStart]       = useState("");
  const [end, setEnd]           = useState("");

  function submit() {
    setError(null); setFe({});
    startTr(async () => {
      const res = await createOkrCycle({ title, periodType, periodStart: start, periodEnd: end });
      if (!res.ok) { setError(res.error); if (res.fieldErrors) setFe(res.fieldErrors); return; }
      onSaved();
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Шинэ OKR мөчлөг</DialogTitle></DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Нэр</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Жишээ: 2026 I улирал" />
            {fe.title && <p className="text-xs text-danger-emphasis">{fe.title}</p>}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Төрөл</Label>
            <Select value={periodType} onValueChange={(v) => setType(v as OkrPeriodType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {OKR_PERIOD_TYPE.map((p) => (
                  <SelectItem key={p} value={p}>{OKR_PERIOD_TYPE_LABELS[p]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Эхлэх огноо</Label>
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              {fe.periodStart && <p className="text-xs text-danger-emphasis">{fe.periodStart}</p>}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Дуусах огноо</Label>
              <Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
              {fe.periodEnd && <p className="text-xs text-danger-emphasis">{fe.periodEnd}</p>}
            </div>
          </div>

          {error && <p className="text-sm text-danger-emphasis rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>Болих</Button>
          <Button onClick={submit} disabled={isPending || !title.trim() || !start || !end}>
            {isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Хадгалж байна...</> : "Үүсгэх"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
