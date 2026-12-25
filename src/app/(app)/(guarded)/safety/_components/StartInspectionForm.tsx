"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldShell, inputClass, UnitCombobox } from "@/components/shared";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { checkFields } from "@/lib/validators/field-errors";
import { startInspectionSchema } from "@/lib/validators/safety-inspections";
import { startInspection } from "@/server/actions/safety-inspections";

type Props = { sheets: { id: string; title: string; questions: number }[]; units: { id: string; name: string }[]; unitRequired: boolean; today: string };

export function StartInspectionForm({ sheets, units, unitRequired, today }: Props) {
  const router = useRouter();
  const [v, setV] = useState({ checklistId: sheets.length === 1 ? sheets[0].id : "", orgUnitId: units.length === 1 ? units[0].id : "", location: "", inspectedOn: today });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors({}); };

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const bad = checkFields(startInspectionSchema, v) ?? {};
    if (unitRequired && !v.orgUnitId) bad.orgUnitId = "Нэгжээ сонгоно уу.";
    if (Object.keys(bad).length > 0) { setErrors(bad); showClientErrors(bad, e.currentTarget); return; }
    start(async () => {
      const res = await startInspection(v);
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
      router.push(`/safety/inspections/${res.data.id}`);
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6" data-testid="inspection-start">
      <FieldShell id="inspection-sheet" label="Хяналтын хуудас" required error={errors.checklistId}>
        <select className={inputClass} value={v.checklistId} onChange={(e) => set("checklistId", e.target.value)}>
          <option value="">Сонгоно уу</option>
          {sheets.map((s) => <option key={s.id} value={s.id}>{s.title} ({s.questions} асуулт)</option>)}
        </select>
      </FieldShell>
      <FieldShell id="inspection-location" label="Газар" required error={errors.location}>
        <Input value={v.location} maxLength={300} placeholder="Жишээ: Агуулах, 2 давхар" onChange={(e) => set("location", e.target.value)} />
      </FieldShell>
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldShell id="inspection-unit" label="Нэгж" required={unitRequired} error={errors.orgUnitId} hint="Энэ нэгжийн ХАБЭА хариуцсан удирдлага үр дүнг харна.">
          <UnitCombobox block units={units} value={v.orgUnitId || undefined} onChange={(x) => set("orgUnitId", x ?? "")} allLabel={unitRequired ? "Сонгоогүй" : "Нэгжгүй"} />
        </FieldShell>
        <FieldShell id="inspection-date" label="Үзлэгийн огноо" required error={errors.inspectedOn}>
          <Input type="date" value={v.inspectedOn} max={today} onChange={(e) => set("inspectedOn", e.target.value)} />
        </FieldShell>
      </div>
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" disabled={pending} onClick={() => router.push("/safety/inspections")}>Буцах</Button>
        <Button type="submit" disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" />} Эхлүүлэх</Button>
      </div>
    </form>
  );
}
