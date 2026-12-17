"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog, DataTable, FieldShell, StatusBadge, type ColumnDef, type StatusVariant } from "@/components/shared";
import { requestCorrection, reviewCorrection } from "@/server/actions/attendance-corrections";
import type { CorrectionRow } from "@/lib/attendance/corrections";

type Row = CorrectionRow & Record<string, unknown>;

const STATUS: Record<CorrectionRow["status"], { label: string; variant: StatusVariant }> = {
  pending: { label: "Хүлээгдэж буй", variant: "warning" },
  approved: { label: "Батлагдсан", variant: "success" },
  rejected: { label: "Татгалзсан", variant: "danger" },
};

const times = (r: CorrectionRow) => ({
  inn: r.requestedIn ? r.requestedIn.slice(11) : "—",
  out: r.requestedOut ? r.requestedOut.slice(5, 10) !== r.workDate.slice(5) && r.requestedOut.slice(0, 10) !== r.workDate
    ? `${r.requestedOut.slice(11)} (+1)` : r.requestedOut.slice(11) : "—",
});

function RequestForm({ initialDate, minDate, maxDate }: { initialDate: string; minDate: string; maxDate: string }) {
  const router = useRouter();
  const [workDate, setWorkDate] = useState(initialDate);
  const [inTime, setInTime] = useState("");
  const [outTime, setOutTime] = useState("");
  const [outNext, setOutNext] = useState(false);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next = new Date(`${workDate}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const outDate = outNext ? next.toISOString().slice(0, 10) : workDate;
    const payload = {
      workDate,
      requestedIn: inTime ? `${workDate}T${inTime}` : "",
      requestedOut: outTime ? `${outDate}T${outTime}` : "",
      reason,
    };
    start(async () => {
      const res = await requestCorrection(payload);
      if (res.ok) {
        toast.success("Хүсэлт илгээгдлээ.");
        setErrors({}); setInTime(""); setOutTime(""); setOutNext(false); setReason("");
        router.refresh();
      } else {
        setErrors(res.fieldErrors ?? { form: res.error });
        toast.error(res.error);
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-border bg-card p-5" aria-labelledby="corr-form-h" data-testid="correction-form">
      <h2 id="corr-form-h" className="font-medium">Шинэ хүсэлт</h2>
      <div className="grid gap-4 md:grid-cols-3">
        <FieldShell id="corr-date" label="Огноо" required error={errors.workDate}>
          <Input type="date" value={workDate} min={minDate} max={maxDate} onChange={(e) => setWorkDate(e.target.value)} />
        </FieldShell>
        <FieldShell id="corr-in" label="Ирсэн цаг" error={errors.requestedIn} hint="Хоёр цагийн аль нэгийг заавал оруулна.">
          <Input type="time" value={inTime} onChange={(e) => setInTime(e.target.value)} />
        </FieldShell>
        <FieldShell id="corr-out" label="Явсан цаг" error={errors.requestedOut}>
          <Input type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} />
        </FieldShell>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={outNext} onChange={(e) => setOutNext(e.target.checked)} />
        Явсан цаг маргааш өдөр (шөнийн ээлж)
      </label>
      <FieldShell id="corr-reason" label="Шалтгаан" required error={errors.reason}>
        <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </FieldShell>
      {errors.form && <p role="alert" className="text-sm text-danger-emphasis">{errors.form}</p>}
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />} Хүсэлт илгээх
      </Button>
    </form>
  );
}

function ReviewDialog({ row, decision, onClose }: { row: CorrectionRow | null; decision: "approved" | "rejected"; onClose: () => void }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  if (!row) return null;
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => { if (!o) { setNote(""); onClose(); } }}
      title={decision === "approved" ? "Засварыг батлах уу?" : "Хүсэлтийг татгалзах уу?"}
      description={`${row.userName} — ${row.workDate}. Батлагдсан засвар тухайн өдрийн ирсэн/явсан цагийг солино.`}
      confirmLabel={decision === "approved" ? "Батлах" : "Татгалзах"}
      variant={decision === "rejected" ? "destructive" : "default"}
      onConfirm={async () => {
        const res = await reviewCorrection(row.id, decision, note.trim() || undefined);
        if (res.ok) { toast.success(decision === "approved" ? "Баталлаа." : "Татгалзлаа."); router.refresh(); }
        else toast.error(res.error);
        setNote("");
        onClose();
      }}
    >
      <FieldShell id="review-note" label="Тайлбар (заавал биш)">
        <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </FieldShell>
    </ConfirmDialog>
  );
}

export function CorrectionsClient({ mine, pending, canReview, initialDate, minDate, maxDate }: {
  mine: CorrectionRow[];
  pending: CorrectionRow[];
  canReview: boolean;
  initialDate: string;
  minDate: string;
  maxDate: string;
}) {
  const [target, setTarget] = useState<{ row: CorrectionRow; decision: "approved" | "rejected" } | null>(null);

  const mineCols: ColumnDef<Row>[] = [
    { key: "workDate", header: "Огноо", sortable: true },
    { key: "requestedIn", header: "Ирсэн", render: (r) => times(r).inn },
    { key: "requestedOut", header: "Явсан", render: (r) => times(r).out },
    { key: "reason", header: "Шалтгаан" },
    { key: "status", header: "Төлөв", render: (r) => <StatusBadge variant={STATUS[r.status].variant} label={STATUS[r.status].label} dot /> },
    { key: "reviewNote", header: "Тайлбар", render: (r) => r.reviewNote ?? "—" },
  ];
  const reviewCols: ColumnDef<Row>[] = [
    { key: "userName", header: "Ажилтан", sortable: true },
    { key: "workDate", header: "Огноо", sortable: true },
    { key: "requestedIn", header: "Ирсэн", render: (r) => times(r).inn },
    { key: "requestedOut", header: "Явсан", render: (r) => times(r).out },
    { key: "reason", header: "Шалтгаан" },
    {
      key: "actions", header: "",
      render: (r) => (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => setTarget({ row: r, decision: "approved" })}>Батлах</Button>
          <Button size="sm" variant="outline" onClick={() => setTarget({ row: r, decision: "rejected" })}>Татгалзах</Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      {canReview && (
        <section className="space-y-3" aria-labelledby="review-h" data-testid="corrections-review">
          <h2 id="review-h" className="font-medium">Шийдвэрлэх хүсэлтүүд</h2>
          <DataTable<Row> columns={reviewCols} data={pending as Row[]} rowKey="id" pageSize={10}
            emptyTitle="Хүлээгдэж буй хүсэлт байхгүй" />
        </section>
      )}
      <RequestForm initialDate={initialDate} minDate={minDate} maxDate={maxDate} />
      <section className="space-y-3" aria-labelledby="mine-h">
        <h2 id="mine-h" className="font-medium">Миний хүсэлтүүд</h2>
        <DataTable<Row> columns={mineCols} data={mine as Row[]} rowKey="id" pageSize={10} emptyTitle="Хүсэлт илгээгээгүй байна" />
      </section>
      <ReviewDialog row={target?.row ?? null} decision={target?.decision ?? "approved"} onClose={() => setTarget(null)} />
    </div>
  );
}
