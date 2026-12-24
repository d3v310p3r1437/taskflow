"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog, FieldShell, UnitCombobox } from "@/components/shared";
import type { PetitionActions } from "@/lib/petitions/rules";
import { answerPetition, assignPetition, changePetitionDue, closePetition, rejectPetition, reopenPetition, startPetition } from "@/server/actions/petitions";
import type { ActionResult } from "@/server/actions/types";
import { FilePicker, type PickedFile } from "./FilePicker";

type Option = { id: string; name: string };
type Dialog = "close" | "reopen" | "reject" | "due";
const TEXT: Record<Dialog, { title: string; description: string; confirm: string; done: string; reason: boolean; danger?: boolean }> = {
  close: { title: "Өргөдлийг хаах уу?", description: "Хариуг иргэнд хүргэсэн бол хаана. Хаасны дараа өөрчлөх боломжгүй.", confirm: "Өргөдлийг хаах", done: "Өргөдлийг хаалаа.", reason: false },
  reopen: { title: "Хариуг буцаах уу?", description: "Хариуцагч дахин хариу бичнэ. Одоогийн хариу түүхэнд үлдэнэ.", confirm: "Дахин нээх", done: "Өргөдлийг дахин нээлээ.", reason: true },
  reject: { title: "Хамаарахгүй гэж тэмдэглэх үү?", description: "Манай байгууллагын чиг үүрэгт хамаарахгүй бол сонгоно. Буцаах боломжгүй.", confirm: "Хамаарахгүй", done: "Хамаарахгүй гэж тэмдэглэлээ.", reason: true, danger: true },
  due: { title: "Хугацаа өөрчлөх", description: "Анхны хугацаа болон шалтгаан түүхэнд үлдэнэ.", confirm: "Хадгалах", done: "Хугацааг өөрчиллөө.", reason: true },
};

export function PetitionActionsPanel({ id, actions, receivedAt, dueDate }: { id: string; actions: PetitionActions; receivedAt: string; dueDate: string }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [reason, setReason] = useState("");
  const [due, setDue] = useState(dueDate);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const keepOpen = useRef(false); // ConfirmDialog asks to close after every confirm
  const show = (d: Dialog) => { setReason(""); setDue(dueDate); setErrors({}); setDialog(d); };
  const close = () => { if (keepOpen.current) { keepOpen.current = false; return; } setDialog(null); };

  async function confirm() {
    if (!dialog) return;
    if (TEXT[dialog].reason && !reason.trim()) { keepOpen.current = true; setErrors({ reason: "Шалтгаанаа бичнэ үү." }); return; }
    const calls: Record<Dialog, () => Promise<ActionResult>> = {
      close: () => closePetition({ id }), reopen: () => reopenPetition({ id, reason }), reject: () => rejectPetition({ id, reason }),
      due: () => changePetitionDue({ id, dueDate: due, reason }),
    };
    const res = await calls[dialog]();
    if (!res.ok) {
      if (res.fieldErrors) { keepOpen.current = true; setErrors(res.fieldErrors); return; }
      toast.error(res.error);
    } else toast.success(TEXT[dialog].done);
    router.refresh();
  }
  const begin = () => start(async () => {
    const res = await startPetition({ id });
    if (res.ok) toast.success("Ажиллаж эхэлснийг тэмдэглэлээ.");
    else toast.error(res.error);
    router.refresh();
  });

  const { edit, start: canStart, changeDue, close: canClose, reopen, reject } = actions;
  if (!(edit || canStart || changeDue || canClose || reopen || reject)) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2" data-testid="petition-actions">
        {canStart && <Button onClick={begin} disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" />} Ажиллаж эхлэх</Button>}
        {canClose && <Button onClick={() => show("close")}>Өргөдлийг хаах</Button>}
        {reopen && <Button variant="outline" onClick={() => show("reopen")}>Дахин нээх</Button>}
        {changeDue && <Button variant="outline" onClick={() => show("due")}>Хугацаа өөрчлөх</Button>}
        {edit && <Link href={`/petitions/${id}/edit`} className="inline-flex h-10 items-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-muted">Мэдээлэл засах</Link>}
        {reject && <Button variant="outline" onClick={() => show("reject")}>Хамаарахгүй</Button>}
      </div>
      {dialog && (
        <ConfirmDialog open onOpenChange={(o) => { if (!o) close(); }} title={TEXT[dialog].title} description={TEXT[dialog].description}
          confirmLabel={TEXT[dialog].confirm} cancelLabel="Буцах" variant={TEXT[dialog].danger ? "destructive" : "default"} onConfirm={confirm}>
          {dialog === "due" && (
            <FieldShell id="petition-new-due" label="Шинэ хугацаа" required error={errors.dueDate}>
              <Input type="date" value={due} min={receivedAt} onChange={(e) => { setDue(e.target.value); setErrors({}); }} />
            </FieldShell>
          )}
          {TEXT[dialog].reason && (
            <FieldShell id="petition-reason" label="Шалтгаан" required error={errors.reason}>
              <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); setErrors({}); }} />
            </FieldShell>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}

export function AssignForm({ id, people, units, assigneeId, orgUnitId }: { id: string; people: Option[]; units: Option[]; assigneeId: string | null; orgUnitId: string | null }) {
  const router = useRouter();
  const [unit, setUnit] = useState(orgUnitId ?? undefined);
  const [who, setWho] = useState(assigneeId ?? undefined);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!unit && !who) { setErrors({ assigneeId: "Нэгж эсвэл хариуцагч сонгоно уу." }); return; }
    start(async () => {
      const res = await assignPetition({ id, orgUnitId: unit, assigneeId: who, note });
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
      setNote("");
      toast.success("Хуваариллаа.");
      router.refresh();
    });
  }
  return (
    <form onSubmit={submit} aria-labelledby="petition-assign-h" className="space-y-4 rounded-xl border border-border bg-card p-5" data-testid="petition-assign">
      <h2 id="petition-assign-h" className="font-medium">Хариуцагч хуваарилах</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldShell id="petition-unit" label="Нэгж" error={errors.orgUnitId} hint="Хоосон бол ажилтны үндсэн нэгж бүртгэгдэнэ.">
          <UnitCombobox block units={units} value={unit} onChange={(x) => { setUnit(x); setErrors({}); }} allLabel="Сонгоогүй" />
        </FieldShell>
        <FieldShell id="petition-assignee" label="Ажилтан" error={errors.assigneeId}>
          <UnitCombobox block units={people} value={who} onChange={(x) => { setWho(x); setErrors({}); }} allLabel="Сонгоогүй"
            searchPlaceholder="Ажилтан хайх…" emptyText="Ийм нэртэй ажилтан олдсонгүй" />
        </FieldShell>
      </div>
      <FieldShell id="petition-assign-note" label="Тайлбар" error={errors.note}>
        <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </FieldShell>
      <div className="flex justify-end"><Button type="submit" disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" />} Хуваарилах</Button></div>
    </form>
  );
}

export function AnswerForm({ id, draft }: { id: string; draft: string }) {
  const router = useRouter();
  const [answer, setAnswer] = useState(draft);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [error, setError] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!answer.trim()) { setError("Хариугаа бичнэ үү."); return; }
    start(async () => {
      const res = await answerPetition({ id, answer, attachments: files });
      if (!res.ok) { setError(res.fieldErrors?.answer); toast.error(res.error); return; }
      toast.success("Хариуг хадгаллаа.");
      router.refresh();
    });
  }
  return (
    <form onSubmit={submit} aria-labelledby="petition-answer-h" className="space-y-4 rounded-xl border border-border bg-card p-5" data-testid="petition-answer-form">
      <div>
        <h2 id="petition-answer-h" className="font-medium">Хариу бичих</h2>
        <p className="mt-1 text-sm text-muted-foreground">Систем иргэнд өөрөө илгээхгүй. Хариуг бичгээр эсвэл утсаар хүргэнэ.</p>
      </div>
      <FieldShell id="petition-answer" label="Хариу" required error={error}>
        <Textarea rows={7} maxLength={10000} value={answer} onChange={(e) => { setAnswer(e.target.value); setError(undefined); }} />
      </FieldShell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <FilePicker files={files} onChange={setFiles} onBusy={setUploading} disabled={pending} />
        <Button type="submit" disabled={pending || uploading}>{pending && <Loader2 className="size-4 animate-spin" />} Хариуг хадгалах</Button>
      </div>
    </form>
  );
}
