"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FieldShell } from "@/components/shared";
import { showClientErrors } from "@/components/shared/form/client-errors";
import type { ChecklistDetail } from "@/lib/safety/inspections";
import { checkFields } from "@/lib/validators/field-errors";
import { checklistSchema } from "@/lib/validators/safety-inspections";
import { saveChecklist, setChecklistActive } from "@/server/actions/safety-inspections";

type Section = { key: number; title: string; text: string };
const lines = (text: string) => text.split(/\r?\n/).map((l) => l.trim());

/** Questions are typed or pasted one per line, so an existing Word or Excel form goes in with one paste. */
export function ChecklistForm({ sheet }: { sheet?: ChecklistDetail }) {
  const router = useRouter();
  const [title, setTitle] = useState(sheet?.title ?? "");
  const [description, setDescription] = useState(sheet?.description ?? "");
  const [sections, setSections] = useState<Section[]>(() => (sheet?.sections ?? [{ title: "", questions: [] }]).map((s, key) => ({ key, title: s.title, text: s.questions.join("\n") })));
  const nextKey = useRef(sections.length);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const edit = (key: number, patch: Partial<Section>) => { setSections((all) => all.map((s) => (s.key === key ? { ...s, ...patch } : s))); setErrors({}); };
  const errorOf = (i: number) => {
    const k = Object.keys(errors).find((x) => x.startsWith(`sections.${i}.questions`));
    const line = k?.split(".")[3];
    return k && (line === undefined ? errors[k] : `${Number(line) + 1}-р мөр: ${errors[k]}`);
  };

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = { id: sheet?.id, title, description, sections: sections.map((s) => ({ title: s.title, questions: lines(s.text) })) };
    const bad = checkFields(checklistSchema, data);
    if (bad) { setErrors(bad); showClientErrors(bad, e.currentTarget); return; }
    start(async () => {
      const res = await saveChecklist(data);
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
      toast.success("Хяналтын хуудсыг хадгаллаа.");
      router.push("/safety/checklists");
    });
  }
  const toggle = () => start(async () => {
    const res = await setChecklistActive({ id: sheet!.id, isActive: !sheet!.isActive });
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(sheet!.isActive ? "Идэвхгүй болголоо. Шинэ үзлэгт сонгогдохгүй." : "Идэвхжүүллээ.");
    router.refresh();
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-5" data-testid="checklist-form">
      <div className="space-y-5 rounded-xl border border-border bg-card p-4 sm:p-6">
        <FieldShell id="checklist-title" label="Нэр" required error={errors.title}><Input value={title} maxLength={200} placeholder="Жишээ: Агуулахын үзлэг" onChange={(e) => { setTitle(e.target.value); setErrors({}); }} /></FieldShell>
        <FieldShell id="checklist-description" label="Тайлбар" error={errors.description}><Textarea rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} /></FieldShell>
        <p className="rounded-md bg-info-subtle px-3 py-2 text-sm text-info-emphasis">Асуултыг «Тийм» гэж хариулбал <strong>аюулгүй</strong> гэсэн утгатай байхаар бичнэ үү. «Үгүй» гэсэн хариулт бүр зөрчилд тооцогдоно.</p>
      </div>
      {sections.map((s, i) => (
        <div key={s.key} role="group" aria-label={`${i + 1}-р хэсэг`} className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <FieldShell id={`section-${s.key}`} label="Хэсгийн нэр" error={errors[`sections.${i}.title`]}><Input value={s.title} maxLength={200} placeholder="Жишээ: Галын аюулгүй байдал" onChange={(e) => edit(s.key, { title: e.target.value })} /></FieldShell>
            </div>
            {sections.length > 1 && <Button type="button" variant="outline" aria-label={`${i + 1}-р хэсгийг хасах`} onClick={() => { setSections((all) => all.filter((x) => x.key !== s.key)); setErrors({}); }}><Trash2 className="size-4" /></Button>}
          </div>
          <FieldShell id={`questions-${s.key}`} label="Асуултууд" required hint={`Нэг мөрөнд нэг асуулт. Word, Excel-ээс хуулж тавьж болно. Одоо ${lines(s.text).filter(Boolean).length} асуулт.`} error={errorOf(i) ?? (i === 0 ? errors.sections : undefined)}>
            <Textarea rows={6} value={s.text} placeholder={"Гал унтраагуур байрандаа, цэнэгтэй байна уу?\nГарц чөлөөтэй байна уу?"} onChange={(e) => edit(s.key, { text: e.target.value })} />
          </FieldShell>
        </div>
      ))}
      <Button type="button" variant="outline" onClick={() => setSections((all) => [...all, { key: nextKey.current++, title: "", text: "" }])}><Plus className="size-4" /> Хэсэг нэмэх</Button>
      <div className="flex flex-wrap justify-end gap-3">
        {sheet && <Button type="button" variant="outline" className="mr-auto" disabled={pending} onClick={toggle}>{sheet.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}</Button>}
        <Button type="button" variant="outline" disabled={pending} onClick={() => router.push("/safety/checklists")}>Буцах</Button>
        <Button type="submit" disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" />} Хадгалах</Button>
      </div>
    </form>
  );
}
