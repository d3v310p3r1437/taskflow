"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Paperclip, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog, FieldShell } from "@/components/shared";
import { uploadViaRoute } from "@/lib/storage/upload-client";
import { MAX_TRIP_ATTACHMENTS } from "@/lib/validators/trips";
import type { TripActions } from "@/lib/trips/rules";
import { cancelTrip, reportTrip, reviewTrip } from "@/server/actions/trips";

type Dialog = "approved" | "rejected" | "cancel";
const TEXT: Record<Dialog, { title: string; description: string; confirm: string; done: string; note: string; required: boolean }> = {
  approved: { title: "Томилолтыг батлах уу?", description: "Томилолтын ажлын өдрүүд ирцэд «Томилолттой» гэж тооцогдоно.", confirm: "Батлах", done: "Томилолтыг баталлаа.", note: "Тайлбар (заавал биш)", required: false },
  rejected: { title: "Хүсэлтийг татгалзах уу?", description: "Хүсэлт гаргагч болон явах хүмүүст мэдэгдэл очно.", confirm: "Татгалзах", done: "Хүсэлтийг татгалзлаа.", note: "Шалтгаан", required: true },
  cancel: { title: "Томилолтыг цуцлах уу?", description: "Батлагдсан байсан бол ирцэд «Томилолттой» гэж тооцохоо болино. Буцаах боломжгүй.", confirm: "Томилолтыг цуцлах", done: "Томилолтыг цуцаллаа.", note: "Шалтгаан", required: true },
};

export function TripActionsPanel({ id, actions }: { id: string; actions: TripActions }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string>();
  const keepOpen = useRef(false); // ConfirmDialog asks to close after every confirm
  const close = () => {
    if (keepOpen.current) { keepOpen.current = false; return; }
    setDialog(null); setNote(""); setNoteError(undefined); };

  async function confirm() {
    if (!dialog) return;
    if (TEXT[dialog].required && !note.trim()) { keepOpen.current = true; setNoteError("Шалтгаанаа бичнэ үү."); return; }
    const res = dialog === "cancel" ? await cancelTrip({ id, reason: note }) : await reviewTrip({ id, decision: dialog, note });
    if (res.ok) toast.success(TEXT[dialog].done);
    else toast.error(res.error);
    router.refresh();
  }

  return (
    <>
      {actions.report && <ReportForm id={id} />}
      {(actions.review || actions.cancel) && (
        <div className="flex flex-wrap gap-2" data-testid="trip-actions">
          {actions.review && <Button onClick={() => setDialog("approved")}>Батлах</Button>}
          {actions.review && <Button variant="outline" onClick={() => setDialog("rejected")}>Татгалзах</Button>}
          {actions.cancel && <Button variant="outline" onClick={() => setDialog("cancel")}>Томилолтыг цуцлах</Button>}
        </div>
      )}
      {dialog && (
        <ConfirmDialog open onOpenChange={(o) => { if (!o) close(); }} title={TEXT[dialog].title} description={TEXT[dialog].description}
          confirmLabel={TEXT[dialog].confirm} cancelLabel="Буцах" variant={dialog === "approved" ? "default" : "destructive"} onConfirm={confirm}>
          <FieldShell id="trip-note" label={TEXT[dialog].note} required={TEXT[dialog].required} error={noteError}>
            <Textarea rows={3} maxLength={500} value={note} onChange={(e) => { setNote(e.target.value); setNoteError(undefined); }} />
          </FieldShell>
        </ConfirmDialog>
      )}
    </>
  );
}

function ReportForm({ id }: { id: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [report, setReport] = useState("");
  const [files, setFiles] = useState<{ fileUrl: string; fileName: string }[]>([]);
  const [error, setError] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();

  async function add(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    const res = await uploadViaRoute("tripAttachment", file);
    setUploading(false);
    if (res.ok) setFiles((p) => [...p, { fileUrl: res.data.url, fileName: res.data.fileName }]);
    else toast.error(res.error);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!report.trim()) { setError("Тайлангаа бичнэ үү."); return; }
    start(async () => {
      const res = await reportTrip({ id, report, attachments: files });
      if (!res.ok) { setError(res.fieldErrors?.report); toast.error(res.error); return; }
      toast.success("Тайлан илгээгдлээ.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-border bg-card p-5" aria-labelledby="trip-report-form-h" data-testid="trip-report-form">
      <h2 id="trip-report-form-h" className="font-medium">Томилолтын тайлан бичих</h2>
      <FieldShell id="trip-report-text" label="Хийсэн ажил, үр дүн" required error={error}>
        <Textarea rows={6} maxLength={5000} value={report} onChange={(e) => { setReport(e.target.value); setError(undefined); }} />
      </FieldShell>
      {files.length > 0 && (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li key={f.fileUrl} className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
              <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{f.fileName}</span>
              <button type="button" aria-label={`${f.fileName}-г хасах`} onClick={() => setFiles((p) => p.filter((x) => x !== f))} className="text-muted-foreground hover:text-danger-emphasis">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input ref={input} type="file" className="hidden" onChange={add} aria-label="Хавсралт файл" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.pptx" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="outline" disabled={uploading || pending || files.length >= MAX_TRIP_ATTACHMENTS} onClick={() => input.current?.click()}>
          {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Файл нэмэх ({files.length}/{MAX_TRIP_ATTACHMENTS})
        </Button>
        <Button type="submit" disabled={pending || uploading}>{pending && <Loader2 className="size-4 animate-spin" />} Тайлан илгээх</Button>
      </div>
    </form>
  );
}
