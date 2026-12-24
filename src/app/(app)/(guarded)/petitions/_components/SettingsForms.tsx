"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldShell, inputClass, StatusBadge } from "@/components/shared";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { PETITION_DAY_MODES, PETITION_DAY_MODE_LABELS } from "@/db/schema/petitions";
import type { PetitionSettings, PetitionTopic } from "@/lib/petitions/core";
import { checkFields } from "@/lib/validators/field-errors";
import { petitionSettingsSchema, petitionTopicSchema } from "@/lib/validators/petitions";
import { savePetitionSettings, savePetitionTopic } from "@/server/actions/petitions";

const card = "space-y-4 rounded-xl border border-border bg-card p-5";

export function DeadlineForm({ settings }: { settings: PetitionSettings | null }) {
  const router = useRouter();
  const [v, setV] = useState({ dueDays: settings ? String(settings.dueDays) : "", dayMode: settings?.dayMode ?? "calendar", warnDays: String(settings?.warnDays ?? 3) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors({}); };
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const bad = checkFields(petitionSettingsSchema, v);
    if (bad) { setErrors(bad); showClientErrors(bad, e.currentTarget); return; }
    start(async () => {
      const res = await savePetitionSettings(v);
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
      toast.success("Тохиргоог хадгаллаа.");
      router.refresh();
    });
  }
  return (
    <form onSubmit={submit} noValidate aria-labelledby="petition-deadline-h" className={card} data-testid="petition-settings">
      <div>
        <h2 id="petition-deadline-h" className="font-medium">Хариу өгөх хугацаа</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Хууль, дотоод журмын дагуу оруулна. Дараа бүртгэх өргөдөлд үйлчилнэ, өмнөх өргөдлийн хугацаа өөрчлөгдөхгүй.
          {!settings && " Одоо тохируулаагүй тул бүртгэгч хугацааг гараар сонгож байна."}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FieldShell id="petition-due-days" label="Хоног" required error={errors.dueDays}>
          <Input type="number" min={1} max={365} value={v.dueDays} onChange={(e) => set("dueDays", e.target.value)} />
        </FieldShell>
        <FieldShell id="petition-day-mode" label="Тооцох арга" required error={errors.dayMode} hint="Ажлын өдөр: амралт, баярын өдрийг алгасна.">
          <select className={inputClass} value={v.dayMode} onChange={(e) => set("dayMode", e.target.value)}>
            {PETITION_DAY_MODES.map((m) => <option key={m} value={m}>{PETITION_DAY_MODE_LABELS[m]}</option>)}
          </select>
        </FieldShell>
        <FieldShell id="petition-warn-days" label="Анхааруулах хоног" required error={errors.warnDays} hint="Хугацаа дуусахаас өмнө.">
          <Input type="number" min={0} max={30} value={v.warnDays} onChange={(e) => set("warnDays", e.target.value)} />
        </FieldShell>
      </div>
      <div className="flex justify-end"><Button type="submit" disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" />} Хадгалах</Button></div>
    </form>
  );
}

export function TopicList({ topics }: { topics: PetitionTopic[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const save = (data: { id?: string; name: string; isActive: boolean }, done: string) => start(async () => {
    const res = await savePetitionTopic(data);
    if (!res.ok) { if (!data.id) setError(res.fieldErrors?.name); toast.error(res.error); return; }
    if (!data.id) setName("");
    toast.success(done);
    router.refresh();
  });
  function add(e: React.FormEvent) {
    e.preventDefault();
    const bad = checkFields(petitionTopicSchema, { name });
    if (bad) { setError(bad.name); return; }
    save({ name, isActive: true }, "Сэдэв нэмлээ.");
  }
  return (
    <section aria-labelledby="petition-topics-h" className={card} data-testid="petition-topics">
      <div>
        <h2 id="petition-topics-h" className="font-medium">Сэдэв</h2>
        <p className="mt-1 text-sm text-muted-foreground">Тайланд сэдвээр бүлэглэнэ. Идэвхгүй болгосон сэдэв хуучин өргөдөлд үлдэж, шинээр сонгогдохгүй.</p>
      </div>
      <form onSubmit={add} noValidate className="flex items-start gap-2">
        <FieldShell id="petition-topic-name" label="Шинэ сэдэв" error={error} className="min-w-0 flex-1">
          <Input value={name} maxLength={150} onChange={(e) => { setName(e.target.value); setError(undefined); }} />
        </FieldShell>
        <Button type="submit" className="mt-7" disabled={pending}>Нэмэх</Button>
      </form>
      {topics.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border">
          {topics.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 break-words">{t.name}</span>
              {!t.isActive && <StatusBadge variant="neutral" label="Идэвхгүй" />}
              <Button type="button" variant="outline" size="sm" disabled={pending} aria-label={`${t.name}: ${t.isActive ? "идэвхгүй болгох" : "идэвхжүүлэх"}`}
                onClick={() => save({ id: t.id, name: t.name, isActive: !t.isActive }, t.isActive ? "Сэдвийг идэвхгүй болголоо." : "Сэдвийг идэвхжүүллээ.")}>
                {t.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
