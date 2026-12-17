"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared";
import { inspectImport, previewImport, commitImport } from "@/server/actions/attendance-import";
import type { InspectResult, ImportPreview, CommitResult } from "@/lib/attendance/import";
import { cn } from "@/lib/utils";

const MAX_BYTES = 5 * 1024 * 1024;
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

type Form = { hasHeader: boolean; combined: boolean; deviceIdCol: string; dateTimeCol: string; dateCol: string; timeCol: string };

const num = (s: string) => (s === "" ? undefined : Number(s));

export function AttendanceImportClient() {
  const [file, setFile] = useState<File | null>(null);
  const [inspect, setInspect] = useState<InspectResult | null>(null);
  const [form, setForm] = useState<Form>({ hasHeader: true, combined: true, deviceIdCol: "", dateTimeCol: "", dateCol: "", timeCol: "" });
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<CommitResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, start] = useTransition();

  function reset() { setFile(null); setInspect(null); setPreview(null); setResult(null); setError(null); }

  function payload(): FormData | null {
    if (!file) return null;
    const fd = new FormData();
    fd.set("file", file);
    fd.set("mapping", JSON.stringify({
      hasHeader: form.hasHeader,
      deviceIdCol: num(form.deviceIdCol),
      ...(form.combined ? { dateTimeCol: num(form.dateTimeCol) } : { dateCol: num(form.dateCol), timeCol: num(form.timeCol) }),
    }));
    return fd;
  }

  function onPick(f: File | null) {
    reset();
    if (!f) return;
    if (!/\.(csv|xlsx)$/i.test(f.name)) { setError("Зөвхөн .csv эсвэл .xlsx файл оруулна уу."); return; }
    if (f.size > MAX_BYTES) { setError("Файлын хэмжээ 5MB-аас хэтрэхгүй байх ёстой."); return; }
    setFile(f);
    start(async () => {
      const fd = new FormData();
      fd.set("file", f);
      const res = await inspectImport(fd);
      if (!res.ok) { setError(res.error); return; }
      const d = res.data;
      setInspect(d);
      const m = d.mapping;
      setForm({
        hasHeader: m?.hasHeader ?? true,
        combined: m ? m.dateTimeCol !== undefined : true,
        deviceIdCol: m ? String(m.deviceIdCol) : "",
        dateTimeCol: m?.dateTimeCol !== undefined ? String(m.dateTimeCol) : "",
        dateCol: m?.dateCol !== undefined ? String(m.dateCol) : "",
        timeCol: m?.timeCol !== undefined ? String(m.timeCol) : "",
      });
    });
  }

  const mappingReady = form.deviceIdCol !== "" && (form.combined ? form.dateTimeCol !== "" : form.dateCol !== "" && form.timeCol !== "");

  function runPreview() {
    const fd = payload();
    if (!fd) return;
    setError(null); setPreview(null);
    start(async () => {
      const res = await previewImport(fd);
      if (res.ok) setPreview(res.data); else setError(res.error);
    });
  }

  async function runCommit() {
    const fd = payload();
    if (!fd) return;
    const res = await commitImport(fd);
    if (res.ok) { setResult(res.data); setPreview(null); toast.success(`${res.data.inserted} бүртгэл нэмэгдлээ.`); }
    else { setError(res.error); toast.error(res.error); }
  }

  const colLabel = (i: number) => {
    const head = inspect?.sample[0]?.[i];
    return `Багана ${i + 1}${form.hasHeader && head ? ` — ${head}` : ""}`;
  };
  const colSelect = (id: string, value: string, onChange: (v: string) => void) => (
    <select id={id} className={selectClass} value={value} onChange={(e) => { onChange(e.target.value); setPreview(null); }}>
      <option value="">— сонгох —</option>
      {Array.from({ length: inspect?.columnCount ?? 0 }, (_, i) => <option key={i} value={i}>{colLabel(i)}</option>)}
    </select>
  );

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-xl border border-border bg-card p-5" aria-labelledby="file-h">
        <h2 id="file-h" className="font-medium">1. Файл сонгох</h2>
        <input type="file" accept=".csv,.xlsx" aria-label="Ирцийн файл" disabled={pending}
          onChange={(e) => onPick(e.target.files?.[0] ?? null)}
          className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:text-primary-foreground" />
        <p className="text-xs text-muted-foreground">.csv эсвэл .xlsx, 5MB хүртэл. Нэг мөр = нэг бүртгэл (ажилтны ID + огноо, цаг).</p>
      </section>

      {error && <p role="alert" className="rounded-lg bg-danger-subtle px-3 py-2 text-sm text-danger-emphasis">{error}</p>}
      {pending && !inspect && file && <p className="text-sm text-muted-foreground"><Loader2 className="mr-1 inline size-4 animate-spin" />Файл уншиж байна…</p>}

      {inspect && !result && (
        <section className="space-y-4 rounded-xl border border-border bg-card p-5" aria-labelledby="map-h">
          <h2 id="map-h" className="font-medium">2. Багана тааруулах</h2>
          {inspect.mappingFrom && (
            <p className="rounded-lg bg-info-subtle px-3 py-2 text-sm text-info-emphasis">
              {inspect.mappingFrom === "last" ? "Сүүлийн импортын тааруулалтыг санал болгож байна." : "Толгой мөрөөс таамагласан тааруулалт."} Шалгаад засна уу.
            </p>
          )}
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <tbody>
                {inspect.sample.map((r, ri) => (
                  <tr key={ri} className={cn("border-t border-border first:border-t-0", ri === 0 && form.hasHeader && "bg-muted font-medium")}>
                    {r.map((c, ci) => <td key={ci} className="whitespace-nowrap px-2 py-1">{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.hasHeader} onChange={(e) => { setForm({ ...form, hasHeader: e.target.checked }); setPreview(null); }} />
            Эхний мөр нь толгой мөр
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 text-sm"><label htmlFor="c-id" className="font-medium">Ажилтны ID (төхөөрөмжийн)</label>
              {colSelect("c-id", form.deviceIdCol, (v) => setForm({ ...form, deviceIdCol: v }))}</div>
            <fieldset className="space-y-1.5 text-sm">
              <legend className="font-medium">Огноо, цаг</legend>
              <div className="flex gap-4">
                <label className="flex items-center gap-1.5"><input type="radio" checked={form.combined} onChange={() => { setForm({ ...form, combined: true }); setPreview(null); }} /> Нэг баганад</label>
                <label className="flex items-center gap-1.5"><input type="radio" checked={!form.combined} onChange={() => { setForm({ ...form, combined: false }); setPreview(null); }} /> Тусдаа баганад</label>
              </div>
            </fieldset>
            {form.combined ? (
              <div className="space-y-1.5 text-sm"><label htmlFor="c-dt" className="font-medium">Огноо + цаг</label>
                {colSelect("c-dt", form.dateTimeCol, (v) => setForm({ ...form, dateTimeCol: v }))}</div>
            ) : (
              <>
                <div className="space-y-1.5 text-sm"><label htmlFor="c-d" className="font-medium">Огноо</label>
                  {colSelect("c-d", form.dateCol, (v) => setForm({ ...form, dateCol: v }))}</div>
                <div className="space-y-1.5 text-sm"><label htmlFor="c-t" className="font-medium">Цаг</label>
                  {colSelect("c-t", form.timeCol, (v) => setForm({ ...form, timeCol: v }))}</div>
              </>
            )}
          </div>
          <Button onClick={runPreview} disabled={!mappingReady || pending}>
            {pending && <Loader2 className="size-4 animate-spin" />} Урьдчилан харах
          </Button>
        </section>
      )}

      {preview && !result && (
        <section className="space-y-4 rounded-xl border border-border bg-card p-5" aria-labelledby="prev-h">
          <h2 id="prev-h" className="font-medium">3. Урьдчилан харах</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-muted-foreground">Нийт мөр</dt><dd className="text-lg font-semibold">{preview.totalRows}</dd></div>
            <div><dt className="text-muted-foreground">Ажилтантай таарсан</dt><dd className="text-lg font-semibold">{preview.matched} <span className="text-xs font-normal text-muted-foreground">({preview.matchedUsers} хүн)</span></dd></div>
            <div><dt className="text-muted-foreground">Шинээр нэмэгдэх</dt><dd className="text-lg font-semibold text-success-emphasis">{preview.fresh}</dd></div>
            <div><dt className="text-muted-foreground">Давхардсан</dt><dd className="text-lg font-semibold">{preview.duplicates}</dd></div>
          </dl>
          {preview.range && <p className="text-xs text-muted-foreground">Хугацаа: {preview.range.from} — {preview.range.to}</p>}
          {preview.unmatchedCount > 0 && (
            <div className="rounded-lg bg-warning-subtle px-3 py-2 text-sm text-warning-emphasis">
              <p className="font-medium">Ажилтантай холбогдоогүй төхөөрөмжийн ID ({preview.unmatchedCount}) — алгасагдана:</p>
              <p className="break-words">{preview.unmatchedDeviceIds.join(", ")}{preview.unmatchedCount > preview.unmatchedDeviceIds.length ? " …" : ""}</p>
              <p className="mt-1 text-xs">«Ирцийн тохиргоо» хуудсанд төхөөрөмжийн ID-г оноож болно.</p>
            </div>
          )}
          {preview.inactive.length > 0 && (
            <div className="rounded-lg bg-warning-subtle px-3 py-2 text-sm text-warning-emphasis">
              <p className="font-medium">Идэвхгүй ажилтны бүртгэл алгасагдана:</p>
              <p>{preview.inactive.map((i) => `${i.name} (${i.deviceUserId})`).join(", ")}</p>
            </div>
          )}
          {preview.errorCount > 0 && (
            <div className="rounded-lg bg-danger-subtle px-3 py-2 text-sm text-danger-emphasis">
              <p className="font-medium">Уншиж чадаагүй мөр: {preview.errorCount}</p>
              <ul className="list-disc pl-5">{preview.errors.map((e) => <li key={e.row}>{e.row}-р мөр: {e.message}</li>)}</ul>
            </div>
          )}
          <Button onClick={() => setConfirmOpen(true)} disabled={preview.fresh === 0}>Импортлох</Button>
          {preview.fresh === 0 && <p className="text-xs text-muted-foreground">Шинээр нэмэх бүртгэл алга.</p>}
        </section>
      )}

      {result && (
        <section className="space-y-3 rounded-xl border border-border bg-card p-5" role="status">
          <h2 className="font-medium">Импорт дууслаа</h2>
          <p className="text-sm"><span className="font-semibold text-success-emphasis">{result.inserted}</span> бүртгэл нэмэгдэв, <span className="font-semibold">{result.skipped}</span> алгасагдав (давхардсан, холбогдоогүй ID, идэвхгүй ажилтан, уншигдаагүй мөр).</p>
          <Button variant="outline" onClick={reset}>Өөр файл оруулах</Button>
        </section>
      )}

      <ConfirmDialog
        open={confirmOpen} onOpenChange={setConfirmOpen}
        title="Файлыг импортлох уу?"
        description={preview ? `${preview.fresh} шинэ бүртгэл ирцийн өгөгдөлд нэмэгдэнэ. Ижил файлыг дахин оруулахад давхардахгүй.` : undefined}
        confirmLabel="Импортлох"
        onConfirm={runCommit}
      />
    </div>
  );
}
