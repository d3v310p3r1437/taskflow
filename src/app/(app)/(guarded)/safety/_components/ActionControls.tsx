"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog, FieldShell, UnitCombobox } from "@/components/shared";
import type { SafetyActionView } from "@/lib/safety/core";
import { cancelSafetyAction, changeSafetyAction, finishSafetyAction, returnSafetyAction, verifySafetyAction } from "@/server/actions/safety";
import type { ActionResult } from "@/server/actions/types";
import { PhotoPicker, type PickedPhoto } from "./PhotoPicker";
import { useSave } from "./use-save";

type Dialog = "verify" | "return" | "cancel" | "change";
const TEXT: Record<Dialog, { title: string; description: string; confirm: string; done: string }> = {
  verify: { title: "Арга хэмжээг баталгаажуулах уу?", description: "Хийсэн ажлыг шалгасан бол баталгаажуулна. Буцаах боломжгүй.", confirm: "Баталгаажуулах", done: "Баталгаажууллаа." },
  return: { title: "Арга хэмжээг буцаах уу?", description: "Хариуцагч дахин хийж, тайлбарлана.", confirm: "Буцаах", done: "Хариуцагчид буцаалаа." },
  cancel: { title: "Арга хэмжээг цуцлах уу?", description: "Шалтгаан нь түүхэнд үлдэнэ. Дахин идэвхжүүлэхгүй.", confirm: "Арга хэмжээг цуцлах", done: "Арга хэмжээг цуцаллаа." },
  change: { title: "Арга хэмжээг өөрчлөх", description: "Хариуцагч, хугацааны өөрчлөлт түүхэнд үлдэнэ.", confirm: "Хадгалах", done: "Өөрчлөлтийг хадгаллаа." },
};

/** Buttons and the "done" form of one corrective action. */
export function ActionControls({ action: a, people, today }: { action: SafetyActionView; people: { id: string; name: string }[]; today: string }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [reason, setReason] = useState("");
  const [plan, setPlan] = useState({ title: a.title, assigneeId: a.assigneeId as string | undefined, dueDate: a.dueDate });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const keepOpen = useRef(false); // ConfirmDialog asks to close after every confirm
  const show = (d: Dialog) => { setReason(""); setPlan({ title: a.title, assigneeId: a.assigneeId, dueDate: a.dueDate }); setErrors({}); setDialog(d); };
  const needsReason = dialog === "return" || dialog === "cancel";

  async function confirm() {
    if (!dialog) return;
    if (needsReason && !reason.trim()) { keepOpen.current = true; setErrors({ reason: "Шалтгаанаа бичнэ үү." }); return; }
    const calls: Record<Dialog, () => Promise<ActionResult>> = {
      verify: () => verifySafetyAction({ actionId: a.id }), return: () => returnSafetyAction({ actionId: a.id, reason }),
      cancel: () => cancelSafetyAction({ actionId: a.id, reason }), change: () => changeSafetyAction({ actionId: a.id, ...plan }),
    };
    const res = await calls[dialog]();
    if (!res.ok) {
      if (res.fieldErrors) { keepOpen.current = true; setErrors(res.fieldErrors); return; }
      toast.error(res.error);
    } else toast.success(TEXT[dialog].done);
    router.refresh();
  }

  return (
    <>
      {(a.rights.verify || a.rights.change) && (
        <div className="flex flex-wrap gap-2">
          {a.rights.verify && <Button onClick={() => show("verify")}>Баталгаажуулах</Button>}
          {a.rights.verify && <Button variant="outline" onClick={() => show("return")}>Буцаах</Button>}
          {a.rights.change && <Button variant="outline" onClick={() => show("change")}>Өөрчлөх</Button>}
          {a.rights.change && <Button variant="outline" onClick={() => show("cancel")}>Цуцлах</Button>}
        </div>
      )}
      {a.rights.finish && <FinishForm action={a} />}
      {dialog && (
        <ConfirmDialog open onOpenChange={(o) => { if (o) return; if (keepOpen.current) { keepOpen.current = false; return; } setDialog(null); }}
          title={TEXT[dialog].title} description={TEXT[dialog].description} confirmLabel={TEXT[dialog].confirm} cancelLabel="Болих"
          variant={dialog === "cancel" ? "destructive" : "default"} onConfirm={confirm}>
          {needsReason && (
            <FieldShell id="action-reason" label="Шалтгаан" required error={errors.reason}>
              <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); setErrors({}); }} />
            </FieldShell>
          )}
          {dialog === "change" && (
            <div className="space-y-4">
              <FieldShell id="change-title" label="Юу хийх вэ?" required error={errors.title}>
                <Input value={plan.title} maxLength={500} onChange={(e) => setPlan((p) => ({ ...p, title: e.target.value }))} />
              </FieldShell>
              <FieldShell id="change-assignee" label="Шинэ хариуцагч" required error={errors.assigneeId}>
                <UnitCombobox block units={people} value={plan.assigneeId} onChange={(x) => setPlan((p) => ({ ...p, assigneeId: x }))}
                  allLabel="Сонгоогүй" searchPlaceholder="Ажилтан хайх…" emptyText="Ийм нэртэй ажилтан олдсонгүй" />
              </FieldShell>
              <FieldShell id="change-due" label="Шинэ хугацаа" required error={errors.dueDate}>
                <Input type="date" min={today} value={plan.dueDate} onChange={(e) => setPlan((p) => ({ ...p, dueDate: e.target.value }))} />
              </FieldShell>
            </div>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}

function FinishForm({ action: a }: { action: SafetyActionView }) {
  const [note, setNote] = useState(a.doneNote ?? "");
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const { errors, setErrors, pending, save } = useSave();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) { setErrors({ note: "Юу хийснээ бичнэ үү." }); return; }
    save(() => finishSafetyAction({ actionId: a.id, note, photos }), "Хийсэн гэж тэмдэглэлээ. Өөр хүн шалгаж баталгаажуулна.");
  }
  return (
    <form onSubmit={submit} className="space-y-4 border-t border-border pt-4" data-testid="finish-form">
      <FieldShell id={`finish-${a.id}`} label="Юу хийсэн бэ?" required error={errors.note}>
        <Textarea rows={3} maxLength={2000} value={note} onChange={(e) => { setNote(e.target.value); setErrors({}); }} />
      </FieldShell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PhotoPicker photos={photos} onChange={setPhotos} onBusy={setUploading} disabled={pending} />
        <Button type="submit" disabled={pending || uploading}>{pending && <Loader2 className="size-4 animate-spin" />} Хийсэн</Button>
      </div>
    </form>
  );
}
