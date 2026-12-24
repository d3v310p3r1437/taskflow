"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/shared/form/NumberInput";
import { Textarea } from "@/components/ui/textarea";
import { FieldShell, inputClass } from "@/components/shared";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { checkFields } from "@/lib/validators/field-errors";
import { createTripSchema } from "@/lib/validators/trips";
import { TRIP_TRANSPORTS, TRIP_TRANSPORT_LABELS } from "@/db/schema/trips";
import { createTrip } from "@/server/actions/trips";
import { MemberPicker, type Person } from "./MemberPicker";

export function NewTripForm({ people, meId, today, minDate }: { people: Person[]; meId: string; today: string; minDate: string }) {
  const router = useRouter();
  const [v, setV] = useState({
    destination: "", purpose: "", startDate: today, endDate: today, transport: "car", costAmount: "", costNote: "",
    memberIds: people.some((p) => p.id === meId) ? [meId] : [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((p) => ({ ...p, [k]: val }));
    setErrors(({ [k]: _gone, ...rest }) => { void _gone; return rest; });
  };

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const bad = checkFields(createTripSchema, v);
    if (bad) { setErrors(bad); showClientErrors(bad, e.currentTarget); return; }
    start(async () => {
      const res = await createTrip(v);
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
      toast.success("Хүсэлт илгээгдлээ.");
      if (res.data.onLeave.length > 0) toast.warning(`Энэ хугацаанд чөлөөтэй: ${res.data.onLeave.join(", ")}`);
      router.push(`/trips/${res.data.id}`);
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5" data-testid="trip-form">
      <FieldShell id="trip-destination" label="Очих газар" required error={errors.destination}>
        <Input value={v.destination} maxLength={300} onChange={(e) => set("destination", e.target.value)} placeholder="Жишээ: Дархан-Уул аймаг" />
      </FieldShell>
      <FieldShell id="trip-purpose" label="Зорилго" required error={errors.purpose}>
        <Textarea rows={3} value={v.purpose} maxLength={2000} onChange={(e) => set("purpose", e.target.value)} />
      </FieldShell>
      <div className="grid gap-4 sm:grid-cols-3">
        <FieldShell id="trip-start" label="Эхлэх өдөр" required error={errors.startDate}>
          <Input type="date" value={v.startDate} min={minDate} onChange={(e) => set("startDate", e.target.value)} />
        </FieldShell>
        <FieldShell id="trip-end" label="Дуусах өдөр" required error={errors.endDate}>
          <Input type="date" value={v.endDate} min={v.startDate || minDate} onChange={(e) => set("endDate", e.target.value)} />
        </FieldShell>
        <FieldShell id="trip-transport" label="Унаа" required error={errors.transport}>
          <select className={inputClass} value={v.transport} onChange={(e) => set("transport", e.target.value)}>
            {TRIP_TRANSPORTS.map((t) => <option key={t} value={t}>{TRIP_TRANSPORT_LABELS[t]}</option>)}
          </select>
        </FieldShell>
      </div>
      <MemberPicker people={people} value={v.memberIds} onChange={(ids) => set("memberIds", ids)} error={errors.memberIds} />
      <div className="grid gap-4 sm:grid-cols-3">
        <FieldShell id="trip-cost" label="Зардал (₮)" error={errors.costAmount} hint="Заавал биш, зөвхөн бүртгэл.">
          <NumberInput value={v.costAmount} onValueChange={(raw) => set("costAmount", raw)} />
        </FieldShell>
        <FieldShell id="trip-cost-note" label="Зардлын тайлбар" error={errors.costNote} className="sm:col-span-2">
          <Input value={v.costNote} maxLength={500} onChange={(e) => set("costNote", e.target.value)} />
        </FieldShell>
      </div>
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.push("/trips")} disabled={pending}>Буцах</Button>
        <Button type="submit" disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" />} Хүсэлт илгээх</Button>
      </div>
    </form>
  );
}
