"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Loader2, PencilRuler } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { EmptyState, DataCardField } from "@/components/shared";
import {
  createKpiDefinition, updateKpiDefinition, setKpiDefinitionActive, enterKpiValue,
  type KpiDefinitionRow, type KpiScopeOptions,
} from "@/server/actions/kpi";
import { AUTO_METRICS, getAutoMetricDef, METRIC_BASIS_LABELS } from "@/lib/kpi/metric-defs";
import { computePeriodDates } from "@/lib/utils/period";
import { formatKpiValue } from "../../_components/grade";
import type { KpiSource, KpiUnit, KpiScopeType } from "@/db/schema/kpi";

interface Props {
  definitions: KpiDefinitionRow[];
  scope: KpiScopeOptions;
}

const SOURCE_LABELS: Record<KpiSource, string> = { auto: "Автомат", manual: "Гараар" };

export function KpiManageClient({ definitions, scope }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState<KpiDefinitionRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [valueOpen, setValueOpen] = useState(false);
  const [isPending, startTr] = useTransition();

  function openNew() { setEditing(null); setFormOpen(true); }
  function openEdit(d: KpiDefinitionRow) { setEditing(d); setFormOpen(true); }

  function toggleActive(d: KpiDefinitionRow) {
    startTr(async () => {
      await setKpiDefinitionActive(d.id, !d.isActive);
      router.refresh();
    });
  }

  // Төлөв toggle / засах товч — хүснэгт ба картад ижил.
  function renderActiveToggle(d: KpiDefinitionRow) {
    return (
      <button
        onClick={() => toggleActive(d)}
        disabled={isPending}
        className={`rounded-md px-2 py-0.5 text-xs font-medium ${
          d.isActive
            ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400"
            : "bg-muted text-muted-foreground"
        }`}
      >
        {d.isActive ? "Идэвхтэй" : "Идэвхгүй"}
      </button>
    );
  }

  function renderEditButton(d: KpiDefinitionRow) {
    return (
      <button onClick={() => openEdit(d)} className="text-muted-foreground hover:text-foreground">
        <Pencil className="h-4 w-4" />
      </button>
    );
  }

  const manualDefs = definitions.filter((d) => d.source === "manual");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={() => setValueOpen(true)} disabled={manualDefs.length === 0}>
          <PencilRuler className="h-4 w-4 mr-2" />
          Гараар утга оруулах
        </Button>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4 mr-2" />
          Шинэ KPI
        </Button>
      </div>

      {definitions.length === 0 ? (
        <EmptyState title="KPI алга" description="Эхний KPI зорилтоо тодорхойлно уу." />
      ) : (
        <>
          {/* Mobile: карт (<md) */}
          <div className="md:hidden divide-y divide-border rounded-xl border border-border">
            {definitions.map((d) => (
              <div key={d.id} className="p-4">
                <p className="text-sm font-semibold text-foreground">{d.name}</p>
                {d.source === "auto" && d.autoMetric && (
                  <p className="text-xs text-muted-foreground">
                    {getAutoMetricDef(d.autoMetric)?.label ?? d.autoMetric}
                  </p>
                )}
                <div className="mt-2 border-t border-border pt-1">
                  <DataCardField label="Эх сурвалж">{SOURCE_LABELS[d.source as KpiSource]}</DataCardField>
                  <DataCardField label="Зорилт">{formatKpiValue(Number(d.targetValue), d.unit as KpiUnit)}</DataCardField>
                  <DataCardField label="Жин">
                    {d.weight}
                    {d.weight === 0 && (
                      <span className="ml-1 text-xs text-amber-600 dark:text-amber-500">(тооцоонд орохгүй)</span>
                    )}
                  </DataCardField>
                  <DataCardField label="Хамрах хүрээ">{d.scopeLabel}</DataCardField>
                  <DataCardField label="Төлөв">{renderActiveToggle(d)}</DataCardField>
                </div>
                <div className="mt-2 flex justify-end border-t border-border pt-2">
                  {renderEditButton(d)}
                </div>
              </div>
            ))}
          </div>

          {/* Хүснэгт (md-с дээш) */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr className="text-left">
                  <th className="px-4 py-2 font-medium">Нэр</th>
                  <th className="px-4 py-2 font-medium">Эх сурвалж</th>
                  <th className="px-4 py-2 font-medium">Зорилт</th>
                  <th className="px-4 py-2 font-medium">Жин</th>
                  <th className="px-4 py-2 font-medium">Хамрах хүрээ</th>
                  <th className="px-4 py-2 font-medium">Төлөв</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {definitions.map((d) => (
                  <tr key={d.id} className="border-t border-border">
                    <td className="px-4 py-2">
                      <div className="font-medium text-foreground">{d.name}</div>
                      {d.source === "auto" && d.autoMetric && (
                        <div className="text-xs text-muted-foreground">
                          {getAutoMetricDef(d.autoMetric)?.label ?? d.autoMetric}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{SOURCE_LABELS[d.source as KpiSource]}</td>
                    <td className="px-4 py-2 text-foreground">{formatKpiValue(Number(d.targetValue), d.unit as KpiUnit)}</td>
                    <td className="px-4 py-2 text-foreground">
                      {d.weight}
                      {d.weight === 0 && (
                        <div className="text-xs text-amber-600 dark:text-amber-500">Жин 0 — тооцоонд орохгүй</div>
                      )}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{d.scopeLabel}</td>
                    <td className="px-4 py-2">{renderActiveToggle(d)}</td>
                    <td className="px-4 py-2 text-right">{renderEditButton(d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {formOpen && (
        <DefinitionDialog
          key={editing?.id ?? "new"}
          editing={editing}
          scope={scope}
          onClose={() => setFormOpen(false)}
          onSaved={() => { setFormOpen(false); router.refresh(); }}
        />
      )}

      {valueOpen && (
        <ManualValueDialog
          manualDefs={manualDefs}
          users={scope.users}
          onClose={() => setValueOpen(false)}
          onSaved={() => { setValueOpen(false); router.refresh(); }}
        />
      )}
    </div>
  );
}

// ── Тодорхойлолтын dialog ──────────────────────────────────────
function DefinitionDialog({
  editing, scope, onClose, onSaved,
}: {
  editing: KpiDefinitionRow | null;
  scope: KpiScopeOptions;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [isPending, startTr] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  const [name, setName]               = useState(editing?.name ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [source, setSource]           = useState<KpiSource>((editing?.source as KpiSource) ?? "auto");
  const [autoMetric, setAutoMetric]   = useState(editing?.autoMetric ?? "");
  const [unit, setUnit]               = useState<KpiUnit>((editing?.unit as KpiUnit) ?? "percent");
  const [targetValue, setTargetValue] = useState(editing ? String(editing.targetValue) : "");
  const [weight, setWeight]           = useState(editing ? String(editing.weight) : "10");
  const [scopeType, setScopeType]     = useState<KpiScopeType>((editing?.scopeType as KpiScopeType) ?? "all");
  const [scopeId, setScopeId]         = useState(editing?.scopeId ?? "");
  const [sortOrder, setSortOrder]     = useState(editing ? String(editing.sortOrder) : "0");
  const [isActive, setIsActive]       = useState(editing?.isActive ?? true);

  // auto metric сонгоход unit автоматаар тодорхойлогдоно
  const effectiveUnit = source === "auto" ? (getAutoMetricDef(autoMetric)?.unit ?? unit) : unit;

  function submit() {
    setError(null); setFe({});
    startTr(async () => {
      const payload = {
        name, description, source, autoMetric,
        unit: effectiveUnit, targetValue, weight, scopeType,
        scopeId: scopeType === "all" ? "" : scopeId,
        sortOrder, isActive,
      };
      const res = editing
        ? await updateKpiDefinition(editing.id, payload)
        : await createKpiDefinition(payload);
      if (!res.ok) {
        setError(res.error);
        if (res.fieldErrors) setFe(res.fieldErrors);
        return;
      }
      onSaved();
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "KPI засах" : "Шинэ KPI"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <Field label="Нэр" error={fe.name}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Жишээ: Даалгаврын гүйцэтгэл" />
          </Field>

          <Field label="Тайлбар" error={fe.description}>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Заавал биш" />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Эх сурвалж" error={fe.source}>
              <Select value={source} onValueChange={(v) => setSource(v as KpiSource)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Автомат</SelectItem>
                  <SelectItem value="manual">Гараар</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            {source === "auto" ? (
              <Field label="Хэмжигдэхүүн" error={fe.autoMetric}>
                <Select value={autoMetric} onValueChange={setAutoMetric}>
                  <SelectTrigger><SelectValue placeholder="Сонгох" /></SelectTrigger>
                  <SelectContent>
                    {AUTO_METRICS.map((mtc) => (
                      <SelectItem key={mtc.key} value={mtc.key}>{mtc.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : (
              <Field label="Нэгж" error={fe.unit}>
                <Select value={unit} onValueChange={(v) => setUnit(v as KpiUnit)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percent">Хувь (%)</SelectItem>
                    <SelectItem value="count">Тоо (ш)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
          </div>

          {source === "auto" && autoMetric && (
            <p className="text-xs text-muted-foreground -mt-2">
              {getAutoMetricDef(autoMetric)?.description} · нэгж: {effectiveUnit === "percent" ? "%" : "ш"}
              {getAutoMetricDef(autoMetric) && (
                <> · хэмжих суурь: {METRIC_BASIS_LABELS[getAutoMetricDef(autoMetric)!.basis]}</>
              )}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={`Зорилт (${effectiveUnit === "percent" ? "%" : "ш"})`} error={fe.targetValue}>
              <Input type="number" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} min={0} />
            </Field>
            <Field label="Жин (%)" error={fe.weight}>
              <Input type="number" value={weight} onChange={(e) => setWeight(e.target.value)} min={0} max={100} />
            </Field>
            <Field label="Эрэмбэ" error={fe.sortOrder}>
              <Input type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} min={0} />
            </Field>
          </div>

          {Number(weight) === 0 && (
            <p className="text-xs text-amber-600 dark:text-amber-500 -mt-2">
              Жин 0 — энэ KPI нийт онооны тооцоонд орохгүй.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Хамрах хүрээ" error={fe.scopeType}>
              <Select value={scopeType} onValueChange={(v) => { setScopeType(v as KpiScopeType); setScopeId(""); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Бүх ажилтан</SelectItem>
                  <SelectItem value="position">Албан тушаал</SelectItem>
                  <SelectItem value="user">Тодорхой ажилтан</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            {scopeType === "position" && (
              <Field label="Албан тушаал" error={fe.scopeId}>
                <Select value={scopeId} onValueChange={setScopeId}>
                  <SelectTrigger><SelectValue placeholder="Сонгох" /></SelectTrigger>
                  <SelectContent>
                    {scope.positions.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            {scopeType === "user" && (
              <Field label="Ажилтан" error={fe.scopeId}>
                <Select value={scopeId} onValueChange={setScopeId}>
                  <SelectTrigger><SelectValue placeholder="Сонгох" /></SelectTrigger>
                  <SelectContent>
                    {scope.users.map((u) => (
                      <SelectItem key={u.id} value={u.id}>{u.lastName} {u.firstName}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Идэвхтэй
          </label>

          {error && (
            <p className="text-sm text-destructive rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>Болих</Button>
          <Button onClick={submit} disabled={isPending}>
            {isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Хадгалж байна...</> : "Хадгалах"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Гараар утга оруулах dialog ─────────────────────────────────
function ManualValueDialog({
  manualDefs, users, onClose, onSaved,
}: {
  manualDefs: KpiDefinitionRow[];
  users: KpiScopeOptions["users"];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [isPending, startTr] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  const now = new Date();
  const defaultPeriod = computePeriodDates("month", now.getFullYear(), now.getMonth() + 1);

  const [kpiDefinitionId, setKpiId] = useState("");
  const [userId, setUserId]         = useState("");
  const [actualValue, setActual]    = useState("");
  const [note, setNote]             = useState("");
  const [start, setStart]           = useState(defaultPeriod.periodStart);
  const [end, setEnd]               = useState(defaultPeriod.periodEnd);

  function submit() {
    setError(null); setFe({});
    startTr(async () => {
      const res = await enterKpiValue({
        kpiDefinitionId, userId, periodStart: start, periodEnd: end, actualValue, note,
      });
      if (!res.ok) {
        setError(res.error);
        if (res.fieldErrors) setFe(res.fieldErrors);
        return;
      }
      onSaved();
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Гараар KPI утга оруулах</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <Field label="KPI" error={fe.kpiDefinitionId}>
            <Select value={kpiDefinitionId} onValueChange={setKpiId}>
              <SelectTrigger><SelectValue placeholder="Сонгох" /></SelectTrigger>
              <SelectContent>
                {manualDefs.map((d) => (
                  <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label="Ажилтан" error={fe.userId}>
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger><SelectValue placeholder="Сонгох" /></SelectTrigger>
              <SelectContent>
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id}>{u.lastName} {u.firstName}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Эхлэх огноо" error={fe.periodStart}>
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="Дуусах огноо" error={fe.periodEnd}>
              <Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>

          <Field label="Бодит утга" error={fe.actualValue}>
            <Input type="number" value={actualValue} onChange={(e) => setActual(e.target.value)} min={0} />
          </Field>

          <Field label="Тэмдэглэл" error={fe.note}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Заавал биш" />
          </Field>

          {error && (
            <p className="text-sm text-destructive rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>Болих</Button>
          <Button onClick={submit} disabled={isPending || !kpiDefinitionId || !userId || !start || !end}>
            {isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Хадгалж байна...</> : "Хадгалах"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
