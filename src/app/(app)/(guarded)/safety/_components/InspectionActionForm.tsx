"use client";

import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldShell, UnitCombobox } from "@/components/shared";
import { actionTitle } from "@/lib/safety/inspection-rules";
import { checkFields } from "@/lib/validators/field-errors";
import { inspectionActionSchema } from "@/lib/validators/safety-inspections";
import { addInspectionAction } from "@/server/actions/safety-inspections";
import { useSave } from "./use-save";

/** One tap on a "no" opens the corrective action with the note as its title. */
export function InspectionActionForm({ answer, people, today }: { answer: { id: string; question: string; note: string | null }; people: { id: string; name: string }[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ title: actionTitle(answer), assigneeId: undefined as string | undefined, dueDate: "" });
  const { errors, setErrors, pending, save } = useSave();
  const set = (p: Partial<typeof v>) => { setV((o) => ({ ...o, ...p })); setErrors({}); };
  if (!open) return <Button type="button" variant="outline" aria-label={`Арга хэмжээ үүсгэх: ${answer.question}`} onClick={() => setOpen(true)}><Plus className="size-4" /> Арга хэмжээ үүсгэх</Button>;
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const data = { answerId: answer.id, ...v };
    const bad = checkFields(inspectionActionSchema, data);
    if (bad) { setErrors({ ...bad, ...(!v.assigneeId && { assigneeId: "Хариуцагч сонгоно уу." }) }); return; }
    save(() => addInspectionAction(data), "Залруулах арга хэмжээ үүсгэлээ.", () => setOpen(false));
  }
  return (
    <form onSubmit={submit} noValidate aria-label="Арга хэмжээ үүсгэх" className="space-y-4 rounded-lg border border-border p-4" data-testid="inspection-action">
      <FieldShell id={`t-${answer.id}`} label="Юу хийх вэ?" required error={errors.title}><Input value={v.title} maxLength={500} onChange={(e) => set({ title: e.target.value })} /></FieldShell>
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldShell id={`a-${answer.id}`} label="Хариуцагч" required error={errors.assigneeId}>
          <UnitCombobox block units={people} value={v.assigneeId} onChange={(x) => set({ assigneeId: x })} allLabel="Сонгоогүй" searchPlaceholder="Ажилтан хайх…" emptyText="Ийм нэртэй ажилтан олдсонгүй" />
        </FieldShell>
        <FieldShell id={`d-${answer.id}`} label="Хугацаа" required error={errors.dueDate}><Input type="date" min={today} value={v.dueDate} onChange={(e) => set({ dueDate: e.target.value })} /></FieldShell>
      </div>
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Болих</Button>
        <Button type="submit" disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" />} Үүсгэх</Button>
      </div>
    </form>
  );
}
