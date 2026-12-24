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
import { PETITION_CHANNELS, PETITION_CHANNEL_LABELS, PETITION_KINDS, PETITION_KIND_LABELS } from "@/db/schema/petitions";
import { checkFields } from "@/lib/validators/field-errors";
import { editPetitionSchema, registerPetitionSchema } from "@/lib/validators/petitions";
import { editPetition, registerPetition } from "@/server/actions/petitions";
import { FilePicker, type PickedFile } from "./FilePicker";

type Option = { id: string; name: string };
export type PetitionFormValues = {
  kind: string; channel: string; topicId: string; subject: string; body: string;
  citizenName: string; citizenPhone: string; citizenAddress: string; subjectUserId: string;
};

/** `id` given: correct an existing petition (no date, deadline or files). */
export function PetitionForm({ id, initial, topics, people, today, deadline }: {
  id?: string; initial: PetitionFormValues; topics: Option[]; people: Option[]; today: string;
  /** How the deadline is set; null: the organization has no setting, the registrar picks the day. */
  deadline: string | null;
}) {
  const router = useRouter();
  const [v, setV] = useState({ ...initial, receivedAt: today, dueDate: "" });
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v, val: string) => {
    setV((p) => ({ ...p, [k]: val }));
    setErrors(({ [k]: _gone, ...rest }) => { void _gone; return rest; });
  };

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = id ? { ...v, id } : { ...v, attachments: files };
    const bad = checkFields(id ? editPetitionSchema : registerPetitionSchema, data) ?? {};
    if (!id && deadline === null && !v.dueDate) bad.dueDate = "Хариу өгөх хугацааг сонгоно уу.";
    if (Object.keys(bad).length > 0) { setErrors(bad); showClientErrors(bad, e.currentTarget); return; }
    start(async () => {
      if (id) {
        const res = await editPetition(data);
        if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
        toast.success("Хадгаллаа.");
        router.push(`/petitions/${id}`);
        return;
      }
      const res = await registerPetition(data);
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
      toast.success(`${res.data.number} дугаартай бүртгэгдлээ.`);
      router.push(`/petitions/${res.data.id}`);
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6" data-testid="petition-form">
      <div className="space-y-5 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <FieldShell id="petition-kind" label="Төрөл" required error={errors.kind}>
            <select className={inputClass} value={v.kind} onChange={(e) => set("kind", e.target.value)}>
              {PETITION_KINDS.map((k) => <option key={k} value={k}>{PETITION_KIND_LABELS[k]}</option>)}
            </select>
          </FieldShell>
          <FieldShell id="petition-channel" label="Ирсэн хэлбэр" required error={errors.channel}>
            <select className={inputClass} value={v.channel} onChange={(e) => set("channel", e.target.value)}>
              {PETITION_CHANNELS.map((c) => <option key={c} value={c}>{PETITION_CHANNEL_LABELS[c]}</option>)}
            </select>
          </FieldShell>
          <FieldShell id="petition-topic" label="Сэдэв" error={errors.topicId}>
            <select className={inputClass} value={v.topicId} onChange={(e) => set("topicId", e.target.value)}>
              <option value="">Сэдэвгүй</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </FieldShell>
        </div>
        {!id && (
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldShell id="petition-received" label="Ирсэн огноо" required error={errors.receivedAt}>
              <Input type="date" value={v.receivedAt} max={today} onChange={(e) => set("receivedAt", e.target.value)} />
            </FieldShell>
            {deadline === null
              ? (
                <FieldShell id="petition-due" label="Хариу өгөх хугацаа" required error={errors.dueDate} hint="Хугацааны тохиргоо хийгдээгүй тул гараар сонгоно.">
                  <Input type="date" value={v.dueDate} min={v.receivedAt} onChange={(e) => set("dueDate", e.target.value)} />
                </FieldShell>
              )
              : <p className="self-end pb-2 text-sm text-muted-foreground" data-testid="petition-deadline">Хариу өгөх хугацаа: {deadline}. Автоматаар тооцогдоно.</p>}
          </div>
        )}
        <FieldShell id="petition-subject" label="Гарчиг" required error={errors.subject} hint="Жагсаалтад харагдана. Иргэний нэр, утас бүү бичээрэй.">
          <Input value={v.subject} maxLength={300} onChange={(e) => set("subject", e.target.value)} />
        </FieldShell>
        <FieldShell id="petition-body" label="Агуулга" required error={errors.body}>
          <Textarea rows={7} maxLength={10000} value={v.body} onChange={(e) => set("body", e.target.value)} />
        </FieldShell>
        <FieldShell id="petition-about" label="Дурдсан ажилтан" error={errors.subjectUserId} hint="Гомдол тодорхой ажилтны тухай бол сонгоно. Тэр хүнд хариуцуулах боломжгүй болно.">
          <UnitCombobox block units={people} value={v.subjectUserId || undefined} onChange={(x) => set("subjectUserId", x ?? "")}
            allLabel="Сонгоогүй" searchPlaceholder="Ажилтан хайх…" emptyText="Ийм нэртэй ажилтан олдсонгүй" />
        </FieldShell>
      </div>
      <fieldset className="space-y-5 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">
        <legend className="sr-only">Иргэний мэдээлэл</legend>
        <div>
          <p aria-hidden className="font-medium">Иргэний мэдээлэл</p>
          <p className="mt-1 text-sm text-muted-foreground">Нэргүй бол хоосон үлдээнэ. Зөвхөн бүртгэсэн хүн, хариуцагч, өргөдөл удирдах эрхтэй хүнд харагдана.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldShell id="petition-citizen" label="Нэр" error={errors.citizenName}>
            <Input value={v.citizenName} maxLength={200} autoComplete="off" onChange={(e) => set("citizenName", e.target.value)} />
          </FieldShell>
          <FieldShell id="petition-phone" label="Утас" error={errors.citizenPhone}>
            <Input value={v.citizenPhone} maxLength={50} autoComplete="off" onChange={(e) => set("citizenPhone", e.target.value)} />
          </FieldShell>
        </div>
        <FieldShell id="petition-address" label="Хаяг" error={errors.citizenAddress}>
          <Input value={v.citizenAddress} maxLength={500} autoComplete="off" onChange={(e) => set("citizenAddress", e.target.value)} />
        </FieldShell>
        {!id && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Өргөдлийн эх, хавсралт</p>
            <FilePicker files={files} onChange={setFiles} onBusy={setUploading} disabled={pending} />
          </div>
        )}
      </fieldset>
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" disabled={pending} onClick={() => router.push(id ? `/petitions/${id}` : "/petitions")}>Буцах</Button>
        <Button type="submit" disabled={pending || uploading}>{pending && <Loader2 className="size-4 animate-spin" />} {id ? "Хадгалах" : "Бүртгэх"}</Button>
      </div>
    </form>
  );
}
