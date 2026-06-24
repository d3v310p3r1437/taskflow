"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared";
import { upsertLegalRecord, deleteLegalRecord } from "@/server/actions/employee-extra";
import {
  LEGAL_RECORD_TYPES, LEGAL_RECORD_TYPE_LABELS,
} from "@/db/schema/employee-extra";
import type { EmployeeLegalRecord } from "@/db/schema";

interface Props {
  profileId:      string;
  canWrite:       boolean;
  legalRecords:   EmployeeLegalRecord[];
}

type LegalForm = {
  id?:         string;
  recordType:  string;
  description: string;
  recordDate:  string;
  resolution:  string;
};
const EMPTY: LegalForm = { recordType: "eruugiin", description: "", recordDate: "", resolution: "" };

const TYPE_COLORS: Record<string, string> = {
  eruugiin:  "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  sahilgiin: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  yos_zuiin: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
};

export function LegalTab({ profileId, canWrite, legalRecords }: Props) {
  const router = useRouter();
  const [open, setOpen]         = useState(false);
  const [form, setForm]         = useState<LegalForm>(EMPTY);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pending, start]        = useTransition();

  const openAdd = () => { setForm(EMPTY); setOpen(true); };
  const openEdit = (r: EmployeeLegalRecord) => {
    setForm({
      id:          r.id,
      recordType:  r.recordType,
      description: r.description,
      recordDate:  r.recordDate ?? "",
      resolution:  r.resolution ?? "",
    });
    setOpen(true);
  };

  const handleSave = () => {
    start(async () => {
      const r = await upsertLegalRecord(profileId, form);
      if (r.ok) { toast.success("Хадгалагдлаа"); setOpen(false); router.refresh(); }
      else toast.error(r.error);
    });
  };

  const handleDelete = (id: string) => {
    start(async () => {
      const r = await deleteLegalRecord(profileId, id);
      if (r.ok) { toast.success("Устгагдлаа"); setDeleteId(null); router.refresh(); }
      else toast.error(r.error);
    });
  };

  return (
    <div className="space-y-5">
      {/* Warning banner */}
      <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-100 px-4 py-3 text-sm text-amber-800 dark:border-amber-700/60 dark:bg-amber-900/30 dark:text-amber-300">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>Энэ хэсэг нь <strong>эмзэг мэдээлэл</strong> агуулна. Зөвхөн эрх бүхий хэрэглэгч харах боломжтой.</span>
      </div>

      {/* Records */}
      <div className="rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <AlertTriangle className="h-4 w-4 text-destructive" />
            Хууль зүйн бүртгэл
            <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {legalRecords.length}
            </span>
          </div>
          {canWrite && (
            <Button size="sm" variant="outline" onClick={openAdd} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" />
              Нэмэх
            </Button>
          )}
        </div>

        {legalRecords.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground text-center">Бүртгэл байхгүй</p>
        ) : (
          <ul className="divide-y divide-border">
            {legalRecords.map(r => (
              <li key={r.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_COLORS[r.recordType] ?? ""}`}>
                      {LEGAL_RECORD_TYPE_LABELS[r.recordType as keyof typeof LEGAL_RECORD_TYPE_LABELS] ?? r.recordType}
                    </span>
                    {r.recordDate && (
                      <span className="text-xs text-muted-foreground">{r.recordDate}</span>
                    )}
                  </div>
                  <p className="text-sm text-foreground whitespace-pre-wrap">{r.description}</p>
                  {r.resolution && (
                    <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">Шийдвэрлэлт: </span>
                      {r.resolution}
                    </div>
                  )}
                </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => openEdit(r)}
                      className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteId(r.id)}
                      className="rounded p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Dialog */}
      <Dialog open={open} onOpenChange={v => { if (!v) setOpen(false); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? "Бүртгэл засах" : "Хууль зүйн бүртгэл нэмэх"}</DialogTitle>
          <DialogDescription>Эрүүгийн, сахилгын болон ёс зүйн зөрчлийн мэдээлэл — эмзэг мэдээлэл</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label>Төрөл <span className="text-destructive">*</span></Label>
              <Select value={form.recordType} onValueChange={v => setForm(f => ({ ...f, recordType: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LEGAL_RECORD_TYPES.map(t => (
                    <SelectItem key={t} value={t}>{LEGAL_RECORD_TYPE_LABELS[t]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Огноо</Label>
              <Input type="date" value={form.recordDate} onChange={e => setForm(f => ({ ...f, recordDate: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Тайлбар <span className="text-destructive">*</span></Label>
              <Textarea
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                placeholder="Хэрэгийн тайлбар..."
                rows={4}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Шийдвэрлэлт</Label>
              <Textarea
                value={form.resolution}
                onChange={e => setForm(f => ({ ...f, resolution: e.target.value }))}
                placeholder="Хэрэг хэрхэн шийдвэрлэгдсэн..."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Цуцлах</Button>
            <Button
              onClick={handleSave}
              disabled={pending || !form.description}
              variant="destructive"
            >
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Хадгалах
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={v => { if (!v) setDeleteId(null); }}
        title="Устгах уу?"
        description="Энэ хууль зүйн бүртгэлийг устгах уу? Буцаах боломжгүй."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={async () => { if (deleteId) { await handleDelete(deleteId); } }}
      />
    </div>
  );
}
