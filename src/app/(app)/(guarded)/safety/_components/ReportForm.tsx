"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FieldShell, inputClass, UnitCombobox } from "@/components/shared";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { HSE_KINDS, HSE_KIND_LABELS, HSE_SEVERITIES, HSE_SEVERITY_LABELS } from "@/db/schema/safety";
import { checkFields } from "@/lib/validators/field-errors";
import { createSafetyReportSchema } from "@/lib/validators/safety";
import { reportSafety } from "@/server/actions/safety";
import { PhotoPicker, type PickedPhoto } from "./PhotoPicker";

const KIND_HINT: Record<string, string> = {
  unsafe_condition: "Эвдэрсэн, хаалтгүй, гэрэлгүй зэрэг осолд хүргэж болох нөхцөл.",
  unsafe_act: "Аюулгүй ажиллагааны дүрэм, заавар зөрчсөн, хамгаалах хэрэгсэлгүй ажилласан зэрэг.",
  near_miss: "Хүн гэмтээгүй ч гэмтэж болох байсан тохиолдол. Зөвхөн эд зүйл эвдэрсэн бол мөн хамаарна.",
  accident: "Ажил үүргээ гүйцэтгэх, ажилдаа ирэх, буцах замд хүн гэмтсэн, амь насаа алдсан.",
  poisoning: "Химийн, биологийн бодис эсвэл цацрагт богино хугацаанд хордсон.",
};

export function ReportForm({ units, unitId, today }: { units: { id: string; name: string }[]; unitId: string; today: string }) {
  const router = useRouter();
  const [v, setV] = useState({ kind: "unsafe_condition", severity: "medium", orgUnitId: unitId, location: "", occurredOn: today, occurredTime: "", description: "", hideReporter: false });
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((p) => ({ ...p, [k]: val }));
    setErrors(({ [k]: _gone, ...rest }) => { void _gone; return rest; });
  };

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = { ...v, photos };
    const bad = checkFields(createSafetyReportSchema, data);
    if (bad) { setErrors(bad); showClientErrors(bad, e.currentTarget); return; }
    start(async () => {
      const res = await reportSafety(data);
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
      toast.success(`${res.data.number} дугаартай илгээгдлээ.`);
      router.push(`/safety/${res.data.id}`);
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6" data-testid="safety-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldShell id="safety-kind" label="Төрөл" required error={errors.kind} hint={KIND_HINT[v.kind]}>
          <select className={inputClass} value={v.kind} onChange={(e) => set("kind", e.target.value)}>
            {HSE_KINDS.map((k) => <option key={k} value={k}>{HSE_KIND_LABELS[k]}</option>)}
          </select>
        </FieldShell>
        <FieldShell id="safety-severity" label="Эрсдэлийн түвшин" required error={errors.severity} hint="Хүний амь нас, эрүүл мэндэд хэр их аюултай вэ? «Маш өндөр» бол яаралтай мэдэгдэнэ.">
          <select className={inputClass} value={v.severity} onChange={(e) => set("severity", e.target.value)}>
            {HSE_SEVERITIES.map((s) => <option key={s} value={s}>{HSE_SEVERITY_LABELS[s]}</option>)}
          </select>
        </FieldShell>
      </div>
      <FieldShell id="safety-location" label="Газар" required error={errors.location}>
        <Input value={v.location} maxLength={300} placeholder="Жишээ: 2-р цех, баруун хаалга" onChange={(e) => set("location", e.target.value)} />
      </FieldShell>
      <div className="grid gap-4 sm:grid-cols-3">
        <FieldShell id="safety-unit" label="Болсон нэгж" error={errors.orgUnitId}>
          <UnitCombobox block units={units} value={v.orgUnitId || undefined} onChange={(x) => set("orgUnitId", x ?? "")} allLabel="Мэдэхгүй / нэгжгүй" />
        </FieldShell>
        <FieldShell id="safety-date" label="Болсон огноо" required error={errors.occurredOn}>
          <Input type="date" value={v.occurredOn} max={today} onChange={(e) => set("occurredOn", e.target.value)} />
        </FieldShell>
        <FieldShell id="safety-time" label="Болсон цаг" error={errors.occurredTime}>
          <Input type="time" value={v.occurredTime} onChange={(e) => set("occurredTime", e.target.value)} />
        </FieldShell>
      </div>
      <FieldShell id="safety-description" label="Юу болсон бэ?" required error={errors.description} hint="Осолдогчийн эрүүл мэндийн дэлгэрэнгүйг энд бүү бичээрэй. Судлах хариуцагч тусад нь бүртгэнэ.">
        <Textarea rows={5} maxLength={5000} value={v.description} onChange={(e) => set("description", e.target.value)} />
      </FieldShell>
      <div className="space-y-2">
        <p className="text-sm font-medium">Зураг</p>
        <PhotoPicker photos={photos} onChange={setPhotos} onBusy={setUploading} disabled={pending} />
      </div>
      <div className="rounded-md bg-muted/50 p-3">
        <label className="flex items-start gap-2 text-sm font-medium">
          <input type="checkbox" className="mt-1" checked={v.hideReporter} onChange={(e) => set("hideReporter", e.target.checked)} aria-describedby="safety-hide-hint" /> Миний нэрийг нууцлах
        </label>
        <p id="safety-hide-hint" className="mt-1 pl-6 text-sm text-muted-foreground">Удирдлага, судлах хариуцагч хэнд ч таны нэр харагдахгүй. Гэхдээ системийн өгөгдлийн санд бүртгэл үлдэх тул бүрэн нэргүй биш.</p>
      </div>
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" disabled={pending} onClick={() => router.push("/safety")}>Буцах</Button>
        <Button type="submit" disabled={pending || uploading}>{pending && <Loader2 className="size-4 animate-spin" />} Мэдээлэх</Button>
      </div>
    </form>
  );
}
