"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserRoundCheck, Plus, Loader2 } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { ConfirmDialog } from "./ConfirmDialog";
import { ubToday } from "@/lib/utils/tz";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { createDelegationSchema } from "@/lib/validators/delegations";
import {
  createDelegation, revokeDelegation, getDelegationCandidates,
  type DelegationRow, type DelegationCandidate,
} from "@/server/actions/delegations";

const STATE: Record<DelegationRow["state"], { label: string; variant: "success" | "info" | "neutral" | "danger" }> = {
  active:   { label: "Идэвхтэй", variant: "success" },
  upcoming: { label: "Удахгүй", variant: "info" },
  ended:    { label: "Дууссан", variant: "neutral" },
  revoked:  { label: "Хүчингүй", variant: "danger" },
};

const fieldClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring";

/**
 * RM-04: dated substitutes. `delegatorId` = whose substitutes (omitted → the viewer's own);
 * `actingFor` = whom the viewer substitutes (own profile only).
 */
export function DelegationsSection({
  rows, actingFor = [], delegatorId, title = "Орлогч",
}: {
  rows: DelegationRow[];
  actingFor?: DelegationRow[];
  delegatorId?: string;
  title?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const [candidates, setCandidates] = useState<DelegationCandidate[] | null>(null);
  const [form, setForm] = useState({ delegateId: "", startsOn: ubToday(), endsOn: ubToday(), note: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);

  // HR view lists both directions; only rows where this person is the delegator are theirs to manage
  const own = delegatorId ? rows.filter((r) => r.delegatorId === delegatorId) : rows;
  const substituting = delegatorId ? rows.filter((r) => r.delegateId === delegatorId && r.state !== "revoked" && r.state !== "ended") : actingFor;

  function openForm() {
    setAdding(true);
    setErrors({});
    setServerError(null);
    if (candidates === null) getDelegationCandidates(delegatorId).then(setCandidates).catch(() => setCandidates([]));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setServerError(null);
    // RM-18: same schema as the server action — inline errors without a round trip.
    const values = { ...form, delegatorId, note: form.note || undefined };
    const clientErrors = checkFields(createDelegationSchema, values);
    if (clientErrors) { setErrors(clientErrors); showClientErrors(clientErrors, e.currentTarget); return; }
    startTransition(async () => {
      const res = await createDelegation(values);
      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        setServerError(res.error);
        return;
      }
      toast.success("Орлогч томилогдлоо");
      setAdding(false);
      setForm({ delegateId: "", startsOn: ubToday(), endsOn: ubToday(), note: "" });
      router.refresh();
    });
  }

  async function revoke() {
    if (!revokeId) return;
    setRevoking(true);
    const res = await revokeDelegation(revokeId).finally(() => setRevoking(false));
    setRevokeId(null);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success("Орлолт хүчингүй боллоо");
    router.refresh();
  }

  return (
    <section id="delegation" aria-labelledby="delegations-title" className="rounded-xl border border-border bg-card p-4 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="delegations-title" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <UserRoundCheck className="h-4 w-4 text-primary" />
          {title}
        </h2>
        {!adding && (
          <button type="button" onClick={openForm} className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted">
            <Plus className="h-3.5 w-3.5" /> Орлогч томилох
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {delegatorId
          ? "Тухайн хугацаанд орлогч энэ ажилтны өгсөн даалгаврыг хаах/буцаах/сунгалт шийдэх, түүнд ирсэн хүсэлтийг шийдэх эрхтэй. Ажил ажилтны нэр дээр үлдэнэ."
          : "Тухайн хугацаанд орлогч таны өгсөн даалгаврыг хаах/буцаах/сунгалт шийдэх, танд ирсэн хүсэлтийг шийдэх эрхтэй. Ажил таны нэр дээр үлдэнэ."}
      </p>

      {adding && (
        <form onSubmit={submit} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="deleg-to" className="text-xs font-medium text-foreground">Орлогч</label>
            <select id="deleg-to" className={fieldClass} value={form.delegateId} disabled={candidates === null || isPending}
              onChange={(e) => setForm({ ...form, delegateId: e.target.value })}
              aria-invalid={!!errors.delegateId} aria-describedby={errors.delegateId ? "deleg-to-err" : undefined}>
              <option value="">{candidates === null ? "Ачаалж байна…" : "— Сонгох —"}</option>
              {(candidates ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {errors.delegateId && <p id="deleg-to-err" className="text-xs text-danger-emphasis">{errors.delegateId}</p>}
          </div>
          <div className="space-y-1">
            <label htmlFor="deleg-from" className="text-xs font-medium text-foreground">Эхлэх</label>
            <input id="deleg-from" type="date" className={fieldClass} value={form.startsOn} disabled={isPending}
              onChange={(e) => setForm({ ...form, startsOn: e.target.value })} aria-invalid={!!errors.startsOn}
              aria-describedby={errors.startsOn ? "deleg-from-err" : undefined} />
            {errors.startsOn && <p id="deleg-from-err" className="text-xs text-danger-emphasis">{errors.startsOn}</p>}
          </div>
          <div className="space-y-1">
            <label htmlFor="deleg-until" className="text-xs font-medium text-foreground">Дуусах</label>
            <input id="deleg-until" type="date" className={fieldClass} value={form.endsOn} disabled={isPending}
              onChange={(e) => setForm({ ...form, endsOn: e.target.value })} aria-invalid={!!errors.endsOn}
              aria-describedby={errors.endsOn ? "deleg-until-err" : undefined} />
            {errors.endsOn && <p id="deleg-until-err" className="text-xs text-danger-emphasis">{errors.endsOn}</p>}
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="deleg-note" className="text-xs font-medium text-foreground">Тэмдэглэл (заавал биш)</label>
            <input id="deleg-note" className={fieldClass} value={form.note} maxLength={500} disabled={isPending}
              onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
          {serverError && !Object.keys(errors).length && <p role="alert" className="text-sm text-danger-emphasis sm:col-span-2">{serverError}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" onClick={() => setAdding(false)} disabled={isPending} className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted">Болих</button>
            <button type="submit" disabled={isPending || !form.delegateId} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Томилох
            </button>
          </div>
        </form>
      )}

      {own.length === 0 ? (
        <p className="text-sm text-muted-foreground">Томилсон орлогч байхгүй.</p>
      ) : (
        <ul className="divide-y divide-border">
          {own.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-foreground">{r.delegateName}</p>
                <p className="text-xs text-muted-foreground">
                  {r.startsOn} – {r.endsOn}{r.source === "leave" ? " · ээлжийн амралт" : ""}{r.note ? ` · ${r.note}` : ""}
                </p>
              </div>
              <StatusBadge variant={STATE[r.state].variant} label={STATE[r.state].label} />
              {(r.state === "active" || r.state === "upcoming") && (
                <button type="button" onClick={() => setRevokeId(r.id)} disabled={isPending || revoking}
                  className="text-xs font-medium text-danger-emphasis hover:underline">
                  Хүчингүй болгох
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {substituting.length > 0 && (
        <div className="rounded-lg bg-info-subtle px-3 py-2 text-sm text-info-emphasis">
          {delegatorId ? "Энэ ажилтан орлож байгаа:" : "Та орлож байна:"}{" "}
          {substituting.map((r) => `${r.delegatorName} (${r.startsOn} – ${r.endsOn})`).join(", ")}
        </div>
      )}

      <ConfirmDialog
        open={revokeId !== null}
        onOpenChange={(o) => { if (!o) setRevokeId(null); }}
        title="Орлолтыг хүчингүй болгох уу?"
        description={delegatorId ? "Орлогч энэ мөчөөс ажилтны оронд шийдвэр гаргах боломжгүй болно." : "Орлогч энэ мөчөөс таны оронд шийдвэр гаргах боломжгүй болно."}
        confirmLabel="Хүчингүй болгох"
        variant="destructive"
        onConfirm={revoke}
      />
    </section>
  );
}
