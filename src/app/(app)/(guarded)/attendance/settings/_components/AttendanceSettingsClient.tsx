"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/shared";
import { updateAttendanceSettings, rotateQrSecret } from "@/server/actions/attendance-admin";
import type { AttendanceSettings } from "@/lib/attendance/types";

const WEEKDAYS = [
  { n: 1, label: "Да" }, { n: 2, label: "Мя" }, { n: 3, label: "Лх" }, { n: 4, label: "Пү" },
  { n: 5, label: "Ба" }, { n: 6, label: "Бя" }, { n: 7, label: "Ня" },
];

type Form = {
  defaultStart: string; defaultEnd: string; workWeekdays: number[];
  lateGraceMin: string; earlyGraceMin: string; defaultBreakMin: string;
  qrOnly: boolean; methods: AttendanceSettings["methods"];
};

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p role="alert" className="text-xs text-danger-emphasis">{msg}</p> : null;
}

export function AttendanceSettingsClient({ initial }: { initial: AttendanceSettings }) {
  const [f, setF] = useState<Form>({
    defaultStart: initial.defaultStart, defaultEnd: initial.defaultEnd, workWeekdays: initial.workWeekdays,
    lateGraceMin: String(initial.lateGraceMin), earlyGraceMin: String(initial.earlyGraceMin),
    defaultBreakMin: String(initial.defaultBreakMin), qrOnly: initial.qrOnly, methods: initial.methods,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [rotateOpen, setRotateOpen] = useState(false);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  function save() {
    setErrors({}); setServerError(null);
    start(async () => {
      const res = await updateAttendanceSettings({
        ...f,
        lateGraceMin: f.lateGraceMin, earlyGraceMin: f.earlyGraceMin, defaultBreakMin: f.defaultBreakMin,
      });
      if (res.ok) { toast.success("Ирцийн тохиргоо хадгалагдлаа."); return; }
      if (res.fieldErrors) setErrors(res.fieldErrors);
      setServerError(res.error);
    });
  }

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-xl border border-border bg-card p-5" aria-labelledby="hours-h">
        <h2 id="hours-h" className="font-medium">Үндсэн ажлын цаг</h2>
        <p className="text-xs text-muted-foreground">Батлагдсан сарын хуваарьгүй ажилтанд энэ цаг хэрэглэгдэнэ.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="space-y-1.5 text-sm"><span className="font-medium">Эхлэх цаг</span>
            <Input type="time" value={f.defaultStart} onChange={(e) => set("defaultStart", e.target.value)} />
            <FieldError msg={errors.defaultStart} /></label>
          <label className="space-y-1.5 text-sm"><span className="font-medium">Дуусах цаг</span>
            <Input type="time" value={f.defaultEnd} onChange={(e) => set("defaultEnd", e.target.value)} />
            <FieldError msg={errors.defaultEnd} /></label>
          <label className="space-y-1.5 text-sm"><span className="font-medium">Завсарлага (мин)</span>
            <Input type="number" min={0} max={180} value={f.defaultBreakMin} onChange={(e) => set("defaultBreakMin", e.target.value)} />
            <FieldError msg={errors.defaultBreakMin} /></label>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">Ажлын өдрүүд</legend>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((d) => {
              const on = f.workWeekdays.includes(d.n);
              return (
                <label key={d.n} className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm ${on ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground"}`}>
                  <input type="checkbox" className="sr-only" checked={on}
                    onChange={() => set("workWeekdays", on ? f.workWeekdays.filter((x) => x !== d.n) : [...f.workWeekdays, d.n])} />
                  {d.label}
                </label>
              );
            })}
          </div>
          <FieldError msg={errors.workWeekdays} />
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm"><span className="font-medium">Хоцролтыг тэвчих (мин)</span>
            <Input type="number" min={0} max={120} value={f.lateGraceMin} onChange={(e) => set("lateGraceMin", e.target.value)} />
            <FieldError msg={errors.lateGraceMin} /></label>
          <label className="space-y-1.5 text-sm"><span className="font-medium">Эрт явахыг тэвчих (мин)</span>
            <Input type="number" min={0} max={120} value={f.earlyGraceMin} onChange={(e) => set("earlyGraceMin", e.target.value)} />
            <FieldError msg={errors.earlyGraceMin} /></label>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-border bg-card p-5" aria-labelledby="methods-h">
        <h2 id="methods-h" className="font-medium">Бүртгэлийн аргууд</h2>
        {([["web", "Вэб товч"], ["qr", "QR код"], ["import", "Файл импорт"]] as const).map(([k, label]) => (
          <div key={k} className="flex items-center justify-between gap-3 text-sm">
            <label htmlFor={`m-${k}`}>{label}</label>
            <Switch id={`m-${k}`} checked={f.methods[k]} onCheckedChange={(v) => set("methods", { ...f.methods, [k]: v })} />
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 border-t border-border pt-4 text-sm">
          <div>
            <label htmlFor="qr-only" className="font-medium">Зөвхөн QR-аар</label>
            <p className="text-xs text-muted-foreground">Идэвхтэй үед вэб товчийн бүртгэлийг сервер татгалзана.</p>
            <FieldError msg={errors.qrOnly} />
          </div>
          <Switch id="qr-only" checked={f.qrOnly} onCheckedChange={(v) => set("qrOnly", v)} />
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border pt-4 text-sm">
          <div>
            <p className="font-medium">QR кодын нууц түлхүүр</p>
            <p className="text-xs text-muted-foreground">Шинэчилбэл өмнө гаргасан бүх QR код тэр даруй хүчингүй болно.</p>
          </div>
          <Button type="button" variant="outline" onClick={() => setRotateOpen(true)}>Түлхүүр шинэчлэх</Button>
        </div>
      </section>

      {serverError && !Object.keys(errors).length && <p role="alert" className="text-sm text-danger-emphasis">{serverError}</p>}
      <Button onClick={save} disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />} Хадгалах
      </Button>

      <ConfirmDialog
        open={rotateOpen} onOpenChange={setRotateOpen} variant="destructive" confirmLabel="Шинэчлэх"
        title="QR түлхүүрийг шинэчлэх үү?"
        description="Өмнө гаргасан бүх QR код тэр даруй хүчингүй болно. Дэлгэц дээрх QR дараагийн шинэчлэлтээр шинэ түлхүүрээр үүснэ."
        onConfirm={async () => {
          const res = await rotateQrSecret();
          if (res.ok) toast.success("QR түлхүүр шинэчлэгдлээ."); else toast.error(res.error);
        }}
      />
    </div>
  );
}
