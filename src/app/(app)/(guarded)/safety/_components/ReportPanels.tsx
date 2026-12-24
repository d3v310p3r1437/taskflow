"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog, FieldShell, inputClass, UnitCombobox } from "@/components/shared";
import { HSE_INJURY_DEGREES, HSE_INJURY_DEGREE_LABELS, HSE_KINDS, HSE_KIND_LABELS, HSE_SEVERITIES, HSE_SEVERITY_LABELS, type HseKind, type HseSeverity } from "@/db/schema/safety";
import { checkFields } from "@/lib/validators/field-errors";
import { addInjurySchema, addSafetyActionSchema } from "@/lib/validators/safety";
import { addInjuryRecord, addSafetyAction, assessSafety, closeSafety, rejectSafety, removeInjuryRecord, saveFindings } from "@/server/actions/safety";
import { useSave } from "./use-save";

type Option = { id: string; name: string };
const CARD = "space-y-4 rounded-xl border border-border bg-card p-5";
const PEOPLE = { allLabel: "Сонгоогүй", searchPlaceholder: "Ажилтан хайх…", emptyText: "Ийм нэртэй ажилтан олдсонгүй" };
const Submit = ({ pending, children }: { pending: boolean; children: React.ReactNode }) => (
  <div className="flex justify-end"><Button type="submit" disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" />} {children}</Button></div>
);

export function ReportButtons({ id, close, reject }: { id: string; close: boolean; reject: boolean }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"close" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const keepOpen = useRef(false); // ConfirmDialog asks to close after every confirm
  const show = (d: "close" | "reject") => { setReason(""); setError(undefined); setDialog(d); };
  async function confirm() {
    if (dialog === "reject" && !reason.trim()) { keepOpen.current = true; setError("Шалтгаанаа бичнэ үү."); return; }
    const res = dialog === "reject" ? await rejectSafety({ id, reason }) : await closeSafety({ id });
    if (res.ok) toast.success(dialog === "reject" ? "Үндэслэлгүй гэж тэмдэглэлээ." : "Мэдээллийг хаалаа.");
    else toast.error(res.error);
    router.refresh();
  }
  return (
    <>
      {close && <Button onClick={() => show("close")}>Мэдээллийг хаах</Button>}
      {reject && <Button variant="outline" onClick={() => show("reject")}>Үндэслэлгүй</Button>}
      {dialog && (
        <ConfirmDialog open onOpenChange={(o) => { if (o) return; if (keepOpen.current) { keepOpen.current = false; return; } setDialog(null); }}
          title={dialog === "close" ? "Мэдээллийг хаах уу?" : "Үндэслэлгүй гэж тэмдэглэх үү?"}
          description={dialog === "close" ? "Шалтгаан, дүгнэлт бичигдсэн байх ёстой. Хаасны дараа дахин нээхгүй." : "Мэдээлсэн хүнд шалтгаан нь харагдана. Буцаах боломжгүй."}
          confirmLabel={dialog === "close" ? "Мэдээллийг хаах" : "Үндэслэлгүй"} cancelLabel="Буцах" variant={dialog === "reject" ? "destructive" : "default"} onConfirm={confirm}>
          {dialog === "reject" && (
            <FieldShell id="safety-reject-reason" label="Шалтгаан" required error={error}>
              <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); setError(undefined); }} />
            </FieldShell>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}

export function AssessForm({ id, initial, units, people }: {
  id: string; initial: { kind: HseKind; severity: HseSeverity; orgUnitId: string | null; investigatorId: string | null }; units: Option[]; people: Option[];
}) {
  const [v, setV] = useState({ kind: initial.kind as string, severity: initial.severity as string, orgUnitId: initial.orgUnitId ?? undefined, investigatorId: initial.investigatorId ?? undefined });
  const { errors, setErrors, pending, save } = useSave();
  const set = (p: Partial<typeof v>) => { setV((o) => ({ ...o, ...p })); setErrors({}); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(() => assessSafety({ id, ...v }), "Хадгаллаа."); }} aria-labelledby="safety-assess-h" className={CARD} data-testid="safety-assess">
      <h2 id="safety-assess-h" className="font-medium">Үнэлж, судлах хариуцагч томилох</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldShell id="assess-kind" label="Төрөл" required error={errors.kind}>
          <select className={inputClass} value={v.kind} onChange={(e) => set({ kind: e.target.value })}>
            {HSE_KINDS.map((k) => <option key={k} value={k}>{HSE_KIND_LABELS[k]}</option>)}
          </select>
        </FieldShell>
        <FieldShell id="assess-severity" label="Эрсдэлийн түвшин" required error={errors.severity}>
          <select className={inputClass} value={v.severity} onChange={(e) => set({ severity: e.target.value })}>
            {HSE_SEVERITIES.map((s) => <option key={s} value={s}>{HSE_SEVERITY_LABELS[s]}</option>)}
          </select>
        </FieldShell>
        <FieldShell id="assess-unit" label="Нэгж" error={errors.orgUnitId}>
          <UnitCombobox block units={units} value={v.orgUnitId} onChange={(x) => set({ orgUnitId: x })} allLabel="Сонгоогүй" />
        </FieldShell>
        <FieldShell id="assess-investigator" label="Судлах хариуцагч" error={errors.investigatorId} hint="Осол, хурц хордлого бол орон тооны бус байнгын комиссын гишүүнийг сонгоно.">
          <UnitCombobox block units={people} value={v.investigatorId} onChange={(x) => set({ investigatorId: x })} {...PEOPLE} />
        </FieldShell>
      </div>
      <Submit pending={pending}>Хадгалах</Submit>
    </form>
  );
}

export function FindingsForm({ id, findings }: { id: string; findings: string }) {
  const [text, setText] = useState(findings);
  const { errors, setErrors, pending, save } = useSave();
  return (
    <form aria-labelledby="safety-findings-h" className={CARD} data-testid="safety-findings"
      onSubmit={(e) => { e.preventDefault(); if (!text.trim()) { setErrors({ findings: "Дүгнэлтээ бичнэ үү." }); return; } save(() => saveFindings({ id, findings: text }), "Дүгнэлтийг хадгаллаа."); }}>
      <h2 id="safety-findings-h" className="font-medium">Шалтгаан, дүгнэлт</h2>
      <FieldShell id="safety-findings" label="Үндсэн шалтгаан, нөлөөлсөн хүчин зүйл, дүгнэлт" required error={errors.findings} hint="Нэгжийн удирдлагад ч харагдана. Эрүүл мэндийн мэдээлэл бүү бичээрэй.">
        <Textarea rows={5} maxLength={10000} value={text} onChange={(e) => { setText(e.target.value); setErrors({}); }} />
      </FieldShell>
      <Submit pending={pending}>Дүгнэлт хадгалах</Submit>
    </form>
  );
}

const NO_INJURY = { userId: undefined as string | undefined, personName: "", degree: "", description: "", lostDays: "0" };
export function InjuryForm({ id, people }: { id: string; people: Option[] }) {
  const [v, setV] = useState(NO_INJURY);
  const { errors, setErrors, pending, save } = useSave();
  const set = (p: Partial<typeof v>) => { setV((o) => ({ ...o, ...p })); setErrors({}); };
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const bad = checkFields(addInjurySchema, { id, ...v });
    if (bad) { setErrors({ ...bad, ...(!v.degree && { degree: "Гэмтлийн зэргийг сонгоно уу." }) }); return; }
    save(() => addInjuryRecord({ id, ...v }), "Осолдогчийг бүртгэлээ.", () => setV(NO_INJURY));
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4 border-t border-border pt-4" data-testid="injury-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldShell id="injury-user" label="Осолдогч ажилтан" error={errors.userId}>
          <UnitCombobox block units={people} value={v.userId} onChange={(x) => set({ userId: x })} {...PEOPLE} />
        </FieldShell>
        <FieldShell id="injury-name" label="Ажилтан биш бол нэр" error={errors.personName}>
          <Input value={v.personName} maxLength={200} autoComplete="off" onChange={(e) => set({ personName: e.target.value })} />
        </FieldShell>
      </div>
      <FieldShell id="injury-degree" label="Гэмтлийн зэрэг" required error={errors.degree}>
        <select className={inputClass} value={v.degree} onChange={(e) => set({ degree: e.target.value })}>
          <option value="">Сонгоно уу</option>
          {HSE_INJURY_DEGREES.map((d) => <option key={d} value={d}>{HSE_INJURY_DEGREE_LABELS[d]}</option>)}
        </select>
      </FieldShell>
      <FieldShell id="injury-description" label="Гэмтэл, хордлогын байдал" required error={errors.description}>
        <Textarea rows={3} maxLength={2000} value={v.description} onChange={(e) => set({ description: e.target.value })} />
      </FieldShell>
      <FieldShell id="injury-days" label="Хөдөлмөрийн чадвар түр алдсан ажлын өдөр" required error={errors.lostDays}>
        <Input type="number" min={0} max={3650} className="max-w-32" value={v.lostDays} onChange={(e) => set({ lostDays: e.target.value })} />
      </FieldShell>
      <Submit pending={pending}>Осолдогч бүртгэх</Submit>
    </form>
  );
}

export function RemoveInjury({ id, injuryId, person }: { id: string; injuryId: string; person: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  async function confirm() {
    const res = await removeInjuryRecord({ id, injuryId });
    if (res.ok) toast.success("Бүртгэлийг хаслаа."); else toast.error(res.error);
    router.refresh();
  }
  return (
    <>
      <button type="button" aria-label={`${person} — бүртгэлийг хасах`} onClick={() => setOpen(true)} className="shrink-0 text-muted-foreground hover:text-danger-emphasis"><X className="size-4" /></button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title="Осолдогчийн бүртгэлийг хасах уу?" description={`${person}. Буцаах боломжгүй.`} confirmLabel="Хасах" cancelLabel="Буцах" variant="destructive" onConfirm={confirm} />
    </>
  );
}

export function AddActionForm({ id, people, today }: { id: string; people: Option[]; today: string }) {
  const EMPTY = { title: "", assigneeId: undefined as string | undefined, dueDate: "" };
  const [v, setV] = useState(EMPTY);
  const { errors, setErrors, pending, save } = useSave();
  const set = (p: Partial<typeof v>) => { setV((o) => ({ ...o, ...p })); setErrors({}); };
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const bad = checkFields(addSafetyActionSchema, { id, ...v });
    if (bad) { setErrors({ ...bad, ...(!v.assigneeId && { assigneeId: "Хариуцагч сонгоно уу." }) }); return; }
    save(() => addSafetyAction({ id, ...v }), "Залруулах арга хэмжээ нэмлээ.", () => setV(EMPTY));
  }
  return (
    <form onSubmit={submit} noValidate aria-label="Арга хэмжээ нэмэх" className="space-y-4 border-t border-border pt-4" data-testid="action-form">
      <FieldShell id="action-title" label="Юу хийх вэ?" required error={errors.title}>
        <Input value={v.title} maxLength={500} onChange={(e) => set({ title: e.target.value })} />
      </FieldShell>
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldShell id="action-assignee" label="Хариуцагч" required error={errors.assigneeId}>
          <UnitCombobox block units={people} value={v.assigneeId} onChange={(x) => set({ assigneeId: x })} {...PEOPLE} />
        </FieldShell>
        <FieldShell id="action-due" label="Хугацаа" required error={errors.dueDate}>
          <Input type="date" min={today} value={v.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
        </FieldShell>
      </div>
      <Submit pending={pending}>Арга хэмжээ нэмэх</Submit>
    </form>
  );
}
