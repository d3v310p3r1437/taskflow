"use client";

import { useState, useRef, useTransition } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import {
  X, Download, UploadCloud, FileSpreadsheet, Loader2, AlertTriangle, CheckCircle2,
} from "lucide-react";
import {
  previewQuizImport,
  commitQuizImport,
  type ImportPreview,
} from "@/server/actions/quiz-import";

interface Props {
  open:          boolean;
  onOpenChange:  (v: boolean) => void;
  onImported:    () => void;
}

export function ImportQuestionsDialog({ open, onOpenChange, onImported }: Props) {
  const [isPending, startTransition] = useTransition();
  const [file, setFile]        = useState<File | null>(null);
  const [autoCreate, setAuto]  = useState(false);
  const [preview, setPreview]  = useState<ImportPreview | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function reset() {
    setFile(null); setPreview(null); setAuto(false); setDragOver(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  function close(v: boolean) {
    if (isPending) return;
    if (!v) reset();
    onOpenChange(v);
  }

  function selectFile(f: File | null) {
    setFile(f);
    setPreview(null);
    if (f) runPreview(f, autoCreate);
  }

  function runPreview(f: File, auto: boolean) {
    const fd = new FormData();
    fd.append("file", f);
    startTransition(async () => {
      const res = await previewQuizImport(fd, auto);
      if (!res.ok) { setPreview(null); toast.error(res.error); return; }
      setPreview(res.data);
    });
  }

  function toggleAuto(v: boolean) {
    setAuto(v);
    if (file) runPreview(file, v); // re-preview so category resolution reflects the choice
  }

  function handleCommit() {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    startTransition(async () => {
      const res = await commitQuizImport(fd, autoCreate);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(
        `${res.data.imported} асуулт импортлогдлоо` +
        (res.data.skipped > 0 ? ` (${res.data.skipped} алгаслаа)` : "") + ".",
      );
      onImported();
      close(false);
    });
  }

  const canImport = !!preview && preview.validCount > 0 && !isPending;

  return (
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-xl -translate-x-1/2 -translate-y-1/2 max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close disabled={isPending} className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 disabled:pointer-events-none">
            <X className="h-4 w-4" />
          </Dialog.Close>

          <Dialog.Title className="text-base font-semibold text-foreground mb-1">
            Excel-ээс импортлох
          </Dialog.Title>
          <Dialog.Description className="text-sm text-muted-foreground mb-5">
            Загварыг татаж бөглөөд, файлыг сонгоно уу.
          </Dialog.Description>

          <div className="space-y-4">
            {/* Template download */}
            <a
              href="/api/quiz/import-template"
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              <Download className="h-4 w-4" />
              Загвар татах (.xlsx)
            </a>

            {/* Drop zone */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault(); setDragOver(false);
                if (isPending) return;
                const f = e.dataTransfer.files?.[0];
                if (f) selectFile(f);
              }}
              onClick={() => !isPending && inputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${dragOver ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"}`}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="hidden"
                onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
              />
              {file ? (
                <span className="inline-flex items-center gap-2 text-sm text-foreground">
                  <FileSpreadsheet className="h-4 w-4 text-primary" />
                  {file.name}
                </span>
              ) : (
                <>
                  <UploadCloud className="h-6 w-6 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">
                    Excel файлыг чирж оруулах эсвэл сонгох
                  </span>
                </>
              )}
            </div>

            {/* Auto-create categories */}
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={autoCreate}
                disabled={isPending}
                onChange={(e) => toggleAuto(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary cursor-pointer"
              />
              <span className="text-foreground">
                Байхгүй ангиллыг автоматаар үүсгэх
                <span className="block text-xs text-muted-foreground">
                  Идэвхгүй үед байхгүй ангилалтай мөр алдаатай гэж тооцогдоно.
                </span>
              </span>
            </label>

            {isPending && !preview && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Боловсруулж байна…
              </div>
            )}

            {/* Preview summary */}
            {preview && (
              <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">Нийт: <b className="text-foreground">{preview.totalRows}</b></span>
                  <span className="inline-flex items-center gap-1 text-green-600">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Зөв: <b>{preview.validCount}</b>
                  </span>
                  {preview.errorCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-destructive">
                      <AlertTriangle className="h-3.5 w-3.5" /> Алдаатай: <b>{preview.errorCount}</b>
                    </span>
                  )}
                </div>

                {autoCreate && preview.newCategories.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Шинээр үүсэх ангилал ({preview.newCategories.length}): {preview.newCategories.join(", ")}
                  </p>
                )}

                {preview.duplicateCount > 0 && (
                  <p className="inline-flex items-center gap-1 text-xs text-amber-600">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Анхаар: {preview.duplicateCount} асуулт ижил текстээр санд аль хэдийн байна (оруулна).
                  </p>
                )}

                {preview.errors.length > 0 && (
                  <div className="max-h-48 overflow-y-auto rounded-lg border border-border bg-card">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-muted/50">
                        <tr>
                          <th className="px-3 py-1.5 text-left font-semibold text-muted-foreground w-16">Мөр</th>
                          <th className="px-3 py-1.5 text-left font-semibold text-muted-foreground">Алдаа</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {preview.errors.map((e, i) => (
                          <tr key={i}>
                            <td className="px-3 py-1.5 text-muted-foreground">{e.rowNo}</td>
                            <td className="px-3 py-1.5 text-foreground">{e.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {preview.errorCount > preview.errors.length && (
                      <p className="px-3 py-1.5 text-xs text-muted-foreground">
                        … нийт {preview.errorCount} алдааны эхний {preview.errors.length}-г харууллаа.
                      </p>
                    )}
                  </div>
                )}

                {preview.validCount === 0 && (
                  <p className="text-xs text-destructive">Импортлох боломжтой зөв мөр алга.</p>
                )}
              </div>
            )}
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <Dialog.Close asChild>
              <button
                disabled={isPending}
                className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                Цуцлах
              </button>
            </Dialog.Close>
            <button
              onClick={handleCommit}
              disabled={!canImport}
              className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {preview ? `${preview.validCount} асуулт импортлох` : "Импортлох"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
