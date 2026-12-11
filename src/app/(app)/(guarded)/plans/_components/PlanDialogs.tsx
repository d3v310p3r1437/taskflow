"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FieldShell, UnitCombobox } from "@/components/shared";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { checkFields, type FieldErrors } from "@/lib/validators/field-errors";
import { planFormSchema, planItemSchema, fulfillmentSchema, fulfillmentReviewSchema } from "@/lib/validators/plans";
import { PLAN_PERIOD_TYPE, PLAN_PERIOD_TYPE_LABELS, type PlanPeriodType } from "@/db/schema/plans";
import { fulfillmentPercentage } from "@/lib/plans/rules";
import {
  createPlan, updatePlan, savePlanItem, saveFulfillment, reviewFulfillment,
  type PlanDetail, type PlanItemNode, type MyPlanItem,
} from "@/server/actions/plans";
import { formatTarget } from "./plan-ui";

const NO_UNIT = "__org__";

function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-danger-emphasis">{error}</p>;
}

/** Runs a server action with client-side validation first (RM-18). */
function useSubmit(formRef: React.RefObject<HTMLDivElement | null>) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<FieldErrors>({});
  function run(clientErrors: FieldErrors | null, action: () => Promise<{ ok: boolean; error?: string; fieldErrors?: FieldErrors }>, onOk: () => void) {
    setError(null); setFe({});
    if (clientErrors) { setFe(clientErrors); if (clientErrors._form) setError(clientErrors._form); showClientErrors(clientErrors, formRef.current); return; }
    start(async () => {
      const r = await action();
      if (!r.ok) { setError(r.error ?? "Алдаа гарлаа."); if (r.fieldErrors) setFe(r.fieldErrors); return; }
      onOk();
    });
  }
  return { pending, error, fe, run };
}

// ── Plan (create / edit) ──────────────────────────────────────
export function PlanDialog({ editing, units, canOrgLevel, onClose, onSaved }: {
  editing?: PlanDetail | null;
  units: { id: string; name: string }[];
  canOrgLevel: boolean;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { pending, error, fe, run } = useSubmit(ref);
  const draft = !editing || editing.status === "draft";
  const year = new Date().getFullYear();
  const [title, setTitle] = useState(editing?.title ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [orgUnitId, setUnit] = useState(editing?.orgUnitId ?? (canOrgLevel ? "" : units[0]?.id ?? ""));
  const [periodType, setPeriodType] = useState<PlanPeriodType>(editing?.periodType ?? "yearly");
  const [periodYear, setYear] = useState(String(editing?.periodYear ?? year));
  const [periodQuarter, setQuarter] = useState(editing?.periodQuarter ? String(editing.periodQuarter) : "");
  const [periodMonth, setMonth] = useState(editing?.periodMonth ? String(editing.periodMonth) : "");
  const [usesWeighting, setWeighting] = useState(editing?.usesWeighting ?? false);

  function submit() {
    const values = { title, description, orgUnitId, periodType, periodYear, periodQuarter, periodMonth, usesWeighting };
    let savedId = editing?.id ?? "";
    run(checkFields(planFormSchema, values),
      async () => {
        if (editing) return updatePlan(editing.id, values);
        const r = await createPlan(values);
        if (r.ok) savedId = r.data.id;
        return r;
      },
      () => { toast.success(editing ? "Төлөвлөгөө хадгалагдлаа." : "Төлөвлөгөө үүслээ."); onSaved(savedId); });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{editing ? "Төлөвлөгөө засах" : "Шинэ төлөвлөгөө"}</DialogTitle></DialogHeader>
        <div ref={ref} className="space-y-4">
          <FieldShell id="plan-title" label="Нэр" required error={fe.title}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} />
          </FieldShell>
          <FieldShell id="plan-desc" label="Тайлбар" error={fe.description}>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          </FieldShell>
          <FieldShell id="plan-unit" label="Нэгж" error={fe.orgUnitId} hint={draft ? undefined : "Идэвхтэй төлөвлөгөөний нэгж, хугацааг өөрчлөхгүй."}>
            <Select value={orgUnitId || NO_UNIT} onValueChange={(v) => setUnit(v === NO_UNIT ? "" : v)} disabled={!draft}>
              <SelectTrigger id="plan-unit"><SelectValue /></SelectTrigger>
              <SelectContent>
                {canOrgLevel && <SelectItem value={NO_UNIT}>Байгууллага (бүхэлдээ)</SelectItem>}
                {units.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </FieldShell>
          <div className="grid gap-4 sm:grid-cols-3">
            <FieldShell id="plan-period" label="Хугацаа" error={fe.periodType}>
              <Select value={periodType} onValueChange={(v) => setPeriodType(v as PlanPeriodType)} disabled={!draft}>
                <SelectTrigger id="plan-period"><SelectValue /></SelectTrigger>
                <SelectContent>{PLAN_PERIOD_TYPE.map((t) => <SelectItem key={t} value={t}>{PLAN_PERIOD_TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
              </Select>
            </FieldShell>
            <FieldShell id="plan-year" label="Он" required error={fe.periodYear}>
              <Input type="number" inputMode="numeric" value={periodYear} onChange={(e) => setYear(e.target.value)} disabled={!draft} />
            </FieldShell>
            {periodType === "quarterly" && (
              <FieldShell id="plan-quarter" label="Улирал" required error={fe.periodQuarter}>
                <Select value={periodQuarter} onValueChange={setQuarter} disabled={!draft}>
                  <SelectTrigger id="plan-quarter"><SelectValue placeholder="Сонгох" /></SelectTrigger>
                  <SelectContent>{[1, 2, 3, 4].map((q) => <SelectItem key={q} value={String(q)}>{["I", "II", "III", "IV"][q - 1]} улирал</SelectItem>)}</SelectContent>
                </Select>
              </FieldShell>
            )}
            {periodType === "monthly" && (
              <FieldShell id="plan-month" label="Сар" required error={fe.periodMonth}>
                <Select value={periodMonth} onValueChange={setMonth} disabled={!draft}>
                  <SelectTrigger id="plan-month"><SelectValue placeholder="Сонгох" /></SelectTrigger>
                  <SelectContent>{Array.from({ length: 12 }, (_, i) => <SelectItem key={i} value={String(i + 1)}>{i + 1}-р сар</SelectItem>)}</SelectContent>
                </Select>
              </FieldShell>
            )}
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={usesWeighting} onCheckedChange={(v) => setWeighting(v === true)} disabled={!draft} className="mt-0.5" />
            <span>
              Зорилтуудад жин ашиглах
              <span className="block text-xs text-muted-foreground">Нэг түвшний зорилтуудын жингийн нийлбэр 100 байна.</span>
            </span>
          </label>
          <ErrorBox error={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>Болих</Button>
          <Button onClick={submit} disabled={pending}>{pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Хадгалах</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Item (create / edit) ──────────────────────────────────────
function UserChecklist({ users, selected, exclude, onChange }: {
  users: { id: string; name: string }[]; selected: string[]; exclude: string; onChange: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => users.filter((u) => u.id !== exclude && u.name.toLowerCase().includes(q.trim().toLowerCase())), [users, exclude, q]);
  return (
    <div className="rounded-md border border-border">
      <div className="relative border-b border-border">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Хайх" aria-label="Хамтрагч хайх" className="border-0 pl-8 shadow-none focus-visible:ring-0" />
      </div>
      <ul className="max-h-40 overflow-y-auto p-1">
        {shown.length === 0 && <li className="px-2 py-1.5 text-xs text-muted-foreground">Олдсонгүй</li>}
        {shown.map((u) => (
          <li key={u.id}>
            <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
              <Checkbox checked={selected.includes(u.id)}
                onCheckedChange={(v) => onChange(v === true ? [...selected, u.id] : selected.filter((x) => x !== u.id))} />
              {u.name}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ItemDialog({ plan, editing, parentId, users, onClose, onSaved }: {
  plan: PlanDetail;
  editing?: PlanItemNode | null;
  parentId?: string | null;
  users: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { pending, error, fe, run } = useSubmit(ref);
  const [title, setTitle] = useState(editing?.title ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [baseline, setBaseline] = useState(editing?.baseline ?? "");
  const [targetDescription, setTargetDesc] = useState(editing?.targetDescription ?? "");
  const [targetValue, setTargetValue] = useState(editing?.targetValue != null ? String(editing.targetValue) : "");
  const [unitOfMeasure, setUom] = useState(editing?.unitOfMeasure ?? "");
  const [weight, setWeight] = useState(editing ? String(editing.weight) : "0");
  const [dueDate, setDue] = useState(editing?.dueDate ?? "");
  const [ownerId, setOwner] = useState(editing?.ownerId ?? "");
  const [collaboratorIds, setCollabs] = useState<string[]>(editing?.collaborators.map((c) => c.id) ?? []);
  const parent = editing?.parentId ?? parentId ?? null;
  // Active plan: reports were made against the target / weight — the server keeps them unchanged.
  const locked = !!editing && plan.status === "active";
  const parentTitle = plan.items.find((i) => i.id === parent)?.title;
  // People already on this item but outside the plan's unit (unit changed later) stay visible and removable.
  const options = useMemo(() => {
    const have = new Set(users.map((u) => u.id));
    const extra = [
      ...(editing?.ownerId && editing.ownerName ? [{ id: editing.ownerId, name: editing.ownerName }] : []),
      ...(editing?.collaborators ?? []),
    ].filter((u) => !have.has(u.id) && (have.add(u.id), true)).map((u) => ({ id: u.id, name: `${u.name} (нэгжээс гадуур)` }));
    return [...users, ...extra];
  }, [users, editing]);

  function submit() {
    const values = {
      planId: plan.id, parentId: parent ?? "", title, description, baseline, targetDescription, targetValue, unitOfMeasure,
      weight, orderIndex: editing?.orderIndex ?? plan.items.filter((i) => i.parentId === parent).length,
      ownerId, collaboratorIds: collaboratorIds.filter((c) => c !== ownerId), dueDate,
    };
    run(checkFields(planItemSchema, values), () => savePlanItem(values, editing?.id),
      () => { toast.success("Зорилт хадгалагдлаа."); onSaved(); });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Зорилт засах" : parent ? "Дэд зорилт нэмэх" : "Зорилт нэмэх"}</DialogTitle>
          {parentTitle && <p className="text-xs text-muted-foreground">Дээд зорилт: {parentTitle}</p>}
        </DialogHeader>
        <div ref={ref} className="space-y-4">
          <FieldShell id="item-title" label="Зорилт" required error={fe.title}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={500} />
          </FieldShell>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldShell id="item-baseline" label="Одоогийн түвшин" error={fe.baseline}>
              <Textarea value={baseline} onChange={(e) => setBaseline(e.target.value)} rows={2} />
            </FieldShell>
            <FieldShell id="item-target-desc" label="Хүрэх үр дүн" error={fe.targetDescription}>
              <Textarea value={targetDescription} onChange={(e) => setTargetDesc(e.target.value)} rows={2} />
            </FieldShell>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <FieldShell id="item-target" label="Тоон зорилт" error={fe.targetValue} hint="Байвал биелэлт = бодит ÷ зорилт">
              <Input type="number" inputMode="decimal" step="any" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} disabled={locked} />
            </FieldShell>
            <FieldShell id="item-uom" label="Хэмжих нэгж" error={fe.unitOfMeasure}>
              <Input value={unitOfMeasure} onChange={(e) => setUom(e.target.value)} maxLength={50} placeholder="ш, ₮, %" disabled={locked} />
            </FieldShell>
            <FieldShell id="item-weight" label="Жин (%)" error={fe.weight} hint={plan.usesWeighting ? "Нэг түвшинд нийлбэр 100" : "Жин ашиглахгүй төлөвлөгөө"}>
              <Input type="number" inputMode="decimal" step="any" min={0} max={100} value={weight} onChange={(e) => setWeight(e.target.value)} disabled={!plan.usesWeighting || locked} />
            </FieldShell>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldShell id="item-owner" label="Хариуцагч" error={fe.ownerId} hint={plan.status === "active" ? "Заавал" : "Идэвхжүүлэхэд заавал"}>
              <UnitCombobox block inline id="item-owner" units={options} value={ownerId || undefined} onChange={(v) => setOwner(v ?? "")}
                allLabel="— Сонгоогүй —" searchPlaceholder="Ажилтан хайх…" emptyText="Ажилтан олдсонгүй" />
            </FieldShell>
            <FieldShell id="item-due" label="Дуусах огноо" error={fe.dueDate}>
              <Input type="date" value={dueDate} onChange={(e) => setDue(e.target.value)} />
            </FieldShell>
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Хамтрагч{collaboratorIds.length > 0 && ` (${collaboratorIds.filter((c) => c !== ownerId).length})`}</p>
            <UserChecklist users={options} selected={collaboratorIds} exclude={ownerId} onChange={setCollabs} />
            {fe.collaboratorIds && <p className="text-xs text-danger-emphasis">{fe.collaboratorIds}</p>}
          </div>
          <FieldShell id="item-desc" label="Тайлбар" error={fe.description}>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </FieldShell>
          <ErrorBox error={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>Болих</Button>
          <Button onClick={submit} disabled={pending}>{pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Хадгалах</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Fulfilment report (owner / collaborator) ──────────────────
export function FulfillmentDialog({ item, onClose, onSaved }: { item: MyPlanItem; onClose: () => void; onSaved: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { pending, error, fe, run } = useSubmit(ref);
  const auto = item.targetValue != null;
  const [actualValue, setActual] = useState(item.open?.actualValue != null ? String(item.open.actualValue) : "");
  const [percentage, setPct] = useState(!auto && item.open ? String(item.open.percentage) : "");
  const [note, setNote] = useState(item.open?.note ?? "");
  const preview = auto && actualValue !== "" && !Number.isNaN(Number(actualValue))
    ? fulfillmentPercentage(item.targetValue, Number(actualValue), null)
    : null;

  function submit(submitNow: boolean) {
    const values = { planItemId: item.id, actualValue: auto ? actualValue : "", percentage: auto ? "" : percentage, note, submit: submitNow };
    const errs = checkFields(fulfillmentSchema, values)
      ?? (auto && actualValue === "" ? { actualValue: "Бодит утгыг оруулна уу." } : null)
      ?? (!auto && percentage === "" ? { percentage: "Биелэлтийн хувийг оруулна уу." } : null);
    run(errs, () => saveFulfillment(values), () => { toast.success(submitNow ? "Биелэлт илгээгдлээ." : "Ноорог хадгалагдлаа."); onSaved(); });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Биелэлт</DialogTitle>
          <p className="text-sm text-muted-foreground">{item.title}</p>
        </DialogHeader>
        <div ref={ref} className="space-y-4">
          {item.targetDescription && <p className="text-xs text-muted-foreground">Хүрэх үр дүн: {item.targetDescription}</p>}
          {auto ? (
            <FieldShell id="ff-actual" label={`Бодит утга (зорилт: ${formatTarget(item.targetValue, item.unitOfMeasure)})`} required error={fe.actualValue}
              hint={preview?.ok ? `Биелэлт: ${preview.pct}%` : undefined}>
              <Input type="number" inputMode="decimal" step="any" min={0} value={actualValue} onChange={(e) => setActual(e.target.value)} />
            </FieldShell>
          ) : (
            <FieldShell id="ff-pct" label="Биелэлтийн хувь (%)" required error={fe.percentage} hint="0–200">
              <Input type="number" inputMode="decimal" step="any" min={0} max={200} value={percentage} onChange={(e) => setPct(e.target.value)} />
            </FieldShell>
          )}
          <FieldShell id="ff-note" label="Тайлбар" error={fe.note}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} placeholder="Юу хийгдсэн, нотлох баримт" />
          </FieldShell>
          <ErrorBox error={error} />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => submit(false)} disabled={pending}>Ноорог хадгалах</Button>
          <Button onClick={() => submit(true)} disabled={pending}>{pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Хянуулахаар илгээх</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Return a report (reason required) ─────────────────────────
export function RejectDialog({ fulfillmentId, onClose, onSaved }: { fulfillmentId: string; onClose: () => void; onSaved: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { pending, error, fe, run } = useSubmit(ref);
  const [note, setNote] = useState("");
  function submit() {
    const values = { decision: "rejected" as const, note };
    run(checkFields(fulfillmentReviewSchema, values), () => reviewFulfillment(fulfillmentId, values),
      () => { toast.success("Биелэлт буцаагдлаа."); onSaved(); });
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Биелэлт буцаах</DialogTitle></DialogHeader>
        <div ref={ref} className="space-y-4">
          <FieldShell id="rej-note" label="Шалтгаан" required error={fe.note}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
          </FieldShell>
          <ErrorBox error={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>Болих</Button>
          <Button variant="destructive" onClick={submit} disabled={pending}>{pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Буцаах</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
