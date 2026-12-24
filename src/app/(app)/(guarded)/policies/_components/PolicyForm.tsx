"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FieldShell } from "@/components/shared";
import { CheckListPicker, type PickItem } from "@/components/shared/form/CheckListPicker";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { checkFields } from "@/lib/validators/field-errors";
import { createPolicySchema, policyInfoSchema, policyVersionSchema, MAX_POLICY_BODY } from "@/lib/validators/policies";
import { uploadViaRoute } from "@/lib/storage/upload-client";
import { createPolicy, savePolicyVersion, updatePolicyInfo } from "@/server/actions/policies";

export type InfoValues = {
  title: string; code: string; category: string; ackDays: string; everyone: boolean;
  unitIds: string[]; positionIds: string[]; includeSubunits: boolean;
};
export type VersionValues = { body: string; fileUrl: string; fileName: string; changeNote: string; effectiveDate: string; requiresAck: boolean };
type Options = { units: PickItem[]; positions: PickItem[]; categories: string[] };
type Part = "all" | "info" | "version";

/** Create (both parts), or edit one part of an existing policy. */
export function PolicyForm({ part, policyId, firstVersion, info, version, options }: {
  part: Part; policyId?: string; firstVersion: boolean; info: InfoValues; version: VersionValues; options: Options;
}) {
  const router = useRouter();
  const [v, setV] = useState({ ...info, ...version });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<typeof v>) => {
    setV((p) => ({ ...p, ...patch }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch))));
  };

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    const res = await uploadViaRoute("policyFile", file);
    setUploading(false);
    if (res.ok) set({ fileUrl: res.data.url, fileName: res.data.fileName });
    else toast.error(res.error);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const bad = checkFields(part === "all" ? createPolicySchema : part === "info" ? policyInfoSchema : policyVersionSchema, v);
    if (bad) { setErrors(bad); showClientErrors(bad, e.currentTarget); return; }
    start(async () => {
      const res = part === "all" ? await createPolicy(v) : part === "info" ? await updatePolicyInfo({ ...v, id: policyId }) : await savePolicyVersion({ ...v, policyId });
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
      toast.success(part === "info" ? "Журмын мэдээлэл хадгалагдлаа." : "Ноорог хадгалагдлаа.");
      router.push(`/policies/${part === "all" && res.data ? res.data.id : policyId}`);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6" data-testid={`policy-form-${part}`}>
      {part !== "version" && (
        <>
          <FieldShell id="policy-title" label="Журмын нэр" required error={errors.title}>
            <Input value={v.title} maxLength={300} onChange={(e) => set({ title: e.target.value })} />
          </FieldShell>
          <div className="grid gap-4 sm:grid-cols-3">
            <FieldShell id="policy-code" label="Код" error={errors.code}>
              <Input value={v.code} maxLength={50} onChange={(e) => set({ code: e.target.value })} placeholder="Жишээ: Ж-12" />
            </FieldShell>
            <FieldShell id="policy-category" label="Ангилал" error={errors.category}>
              <Input value={v.category} maxLength={100} list="policy-categories" onChange={(e) => set({ category: e.target.value })} />
            </FieldShell>
            <FieldShell id="policy-ack-days" label="Танилцах хоног" required error={errors.ackDays}>
              <Input type="number" min={1} max={365} inputMode="numeric" value={v.ackDays} onChange={(e) => set({ ackDays: e.target.value })} />
            </FieldShell>
          </div>
          <datalist id="policy-categories">{options.categories.map((c) => <option key={c} value={c} />)}</datalist>
          <fieldset className="space-y-4">
            <legend className="mb-2 text-sm font-medium text-foreground">Хэнд хамаарах <span className="text-danger-emphasis">*</span></legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={v.everyone} onChange={(e) => set({ everyone: e.target.checked, unitIds: v.unitIds })} /> Бүх ажилтан
            </label>
            {!v.everyone && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <CheckListPicker id="policy-units" legend="Нэгж" items={options.units} value={v.unitIds} onChange={(unitIds) => set({ unitIds })} error={errors.unitIds}
                    searchLabel="Нэгж хайх" emptyText="Нэгж олдсонгүй" />
                  <CheckListPicker id="policy-positions" legend="Албан тушаал" items={options.positions} value={v.positionIds} onChange={(positionIds) => set({ positionIds })} error={errors.positionIds}
                    searchLabel="Албан тушаал хайх" emptyText="Албан тушаал олдсонгүй" />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={v.includeSubunits} onChange={(e) => set({ includeSubunits: e.target.checked })} /> Сонгосон нэгжийн дэд нэгжүүдийг оруулах
                </label>
              </>
            )}
            <p className="text-xs text-muted-foreground">Дараа нь тухайн нэгж, албан тушаалд орсон ажилтан автоматаар хамрагдана.</p>
          </fieldset>
        </>
      )}
      {part !== "info" && (
        <>
          <FieldShell id="policy-body" label="Журмын бичвэр" error={errors.body} hint="Бичвэр эсвэл файлын дор хаяж нэг нь байхад нийтэлнэ.">
            <Textarea rows={10} maxLength={MAX_POLICY_BODY} value={v.body} onChange={(e) => set({ body: e.target.value })} />
          </FieldShell>
          <div className="space-y-2">
            <input ref={input} type="file" className="hidden" onChange={pickFile} aria-label="Журмын файл" accept=".pdf,.doc,.docx" />
            {v.fileUrl ? (
              <p className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{v.fileName}</span>
                <button type="button" aria-label="Файлыг хасах" onClick={() => set({ fileUrl: "", fileName: "" })} className="text-muted-foreground hover:text-danger-emphasis"><X className="h-4 w-4" /></button>
              </p>
            ) : (
              <Button type="button" variant="outline" disabled={uploading || pending} onClick={() => input.current?.click()}>
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Файл оруулах (PDF, Word)
              </Button>
            )}
            {errors.fileUrl && <p role="alert" className="text-xs text-danger-emphasis">{errors.fileUrl}</p>}
          </div>
          {!firstVersion && (
            <FieldShell id="policy-change-note" label="Юу өөрчлөгдсөн" error={errors.changeNote}>
              <Textarea rows={3} maxLength={1000} value={v.changeNote} onChange={(e) => set({ changeNote: e.target.value })} />
            </FieldShell>
          )}
          <FieldShell id="policy-effective" label="Хүчинтэй болох өдөр" required error={errors.effectiveDate} className="sm:max-w-56">
            <Input type="date" value={v.effectiveDate} onChange={(e) => set({ effectiveDate: e.target.value })} />
          </FieldShell>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={v.requiresAck} onChange={(e) => set({ requiresAck: e.target.checked })} />
            <span>{firstVersion ? "Ажилтнууд танилцсанаа баталгаажуулна" : "Ажилтнууд дахин танилцаж баталгаажуулна"}
              {!firstVersion && <span className="block text-xs text-muted-foreground">Тэмдэглээгүй бол өмнөх хувилбартай танилцсан баталгаа хүчинтэй хэвээр.</span>}</span>
          </label>
        </>
      )}
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" disabled={pending} onClick={() => router.push(policyId ? `/policies/${policyId}` : "/policies?tab=manage")}>Буцах</Button>
        <Button type="submit" disabled={pending || uploading}>{pending && <Loader2 className="size-4 animate-spin" />} {part === "info" ? "Хадгалах" : "Ноорог хадгалах"}</Button>
      </div>
    </form>
  );
}
