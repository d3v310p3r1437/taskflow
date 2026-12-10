"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  OKR_LEVEL_RANK, OKR_LEVEL_LABELS, OKR_KR_UNIT, OKR_KR_UNIT_LABELS,
  OKR_KR_SOURCE, OKR_KR_SOURCE_LABELS,
  type OkrLevel, type OkrKrUnit, type OkrKrSource,
} from "@/db/schema/okr";
import { AUTO_METRICS, getAutoMetricDef } from "@/lib/kpi/metric-defs";
import {
  createObjective, updateObjective, createKeyResult, editKeyResult, updateKeyResult, getKeyResultCheckins,
  type OkrObjectiveNode, type OkrKrNode, type AlignmentOption,
} from "@/server/actions/okr";
import { formatDateTime } from "@/lib/utils/format";
import { formatKrValue } from "./okr-ui";

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
      {error && <p className="text-xs text-danger-emphasis">{error}</p>}
    </div>
  );
}

function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className="text-sm text-danger-emphasis rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">
      {error}
    </p>
  );
}

// ── Зорилгын dialog (үүсгэх / засах) ───────────────────────────
export function ObjectiveDialog({
  cycleId, editing, fixedLevel, initialLevel, initialParentId, unitOptions, alignmentOptions, onClose, onSaved,
}: {
  cycleId: string;
  editing?: OkrObjectiveNode | null;
  fixedLevel?: OkrLevel;               // /okr/my → "user"; org/unit сонгуулахгүй
  initialLevel?: OkrLevel;             // "Дэд зорилго" нэмэхэд урьдчилсан түвшин
  initialParentId?: string;            // "Дэд зорилго" нэмэхэд урьдчилсан parent
  unitOptions: { id: string; name: string }[];
  alignmentOptions: AlignmentOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [isPending, startTr] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  const isEdit = !!editing;
  const [level, setLevel]       = useState<OkrLevel>(editing?.level ?? fixedLevel ?? initialLevel ?? "org");
  const [ownerUnitId, setUnit]  = useState(editing?.ownerUnitId ?? "");
  const [parentId, setParentId] = useState(editing?.parentObjectiveId ?? initialParentId ?? "");
  const [title, setTitle]       = useState(editing?.title ?? "");
  const [description, setDesc]  = useState(editing?.description ?? "");
  const [sortOrder, setSort]    = useState(editing ? String(editing.sortOrder) : "0");

  // Холбож болох дээд зорилгууд — түвшнээс дээд (rank бага)
  const parentChoices = alignmentOptions.filter((o) => OKR_LEVEL_RANK[o.level] < OKR_LEVEL_RANK[level]);

  function submit() {
    setError(null); setFe({});
    startTr(async () => {
      const res = isEdit
        ? await updateObjective(editing!.id, { title, description, sortOrder })
        : await createObjective({
            cycleId, level, ownerUnitId: level === "unit" ? ownerUnitId : "",
            parentObjectiveId: parentId, title, description, sortOrder,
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
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Зорилго засах" : "Шинэ зорилго"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {!isEdit && !fixedLevel && (
            <Field label="Түвшин" error={fe.level}>
              <Select value={level} onValueChange={(v) => { setLevel(v as OkrLevel); setParentId(""); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="org">{OKR_LEVEL_LABELS.org}</SelectItem>
                  <SelectItem value="unit">{OKR_LEVEL_LABELS.unit}</SelectItem>
                  <SelectItem value="user">{OKR_LEVEL_LABELS.user}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}

          {!isEdit && level === "unit" && (
            <Field label="Нэгж" error={fe.ownerUnitId}>
              <Select value={ownerUnitId} onValueChange={setUnit}>
                <SelectTrigger><SelectValue placeholder="Сонгох" /></SelectTrigger>
                <SelectContent>
                  {unitOptions.map((u) => (
                    <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          {!isEdit && level !== "org" && (
            <Field label="Дээд зорилготой холбох (сонголтоор)" error={fe.parentObjectiveId}>
              <Select value={parentId || "none"} onValueChange={(v) => setParentId(v === "none" ? "" : v)}>
                <SelectTrigger><SelectValue placeholder="Холбохгүй" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Холбохгүй —</SelectItem>
                  {parentChoices.map((o) => (
                    <SelectItem key={o.id} value={o.id}>[{o.label}] {o.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          <Field label="Гарчиг" error={fe.title}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Зорилгын нэр" />
          </Field>

          <Field label="Тайлбар" error={fe.description}>
            <Textarea value={description} onChange={(e) => setDesc(e.target.value)} placeholder="Заавал биш" rows={3} />
          </Field>

          <Field label="Эрэмбэ" error={fe.sortOrder}>
            <Input type="number" value={sortOrder} onChange={(e) => setSort(e.target.value)} min={0} className="w-28" />
          </Field>

          <ErrorBox error={error} />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>Болих</Button>
          <Button onClick={submit} disabled={isPending || !title.trim()}>
            {isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Хадгалж байна...</> : "Хадгалах"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── KR үүсгэх / засах dialog ───────────────────────────────────
export function KeyResultDialog({
  objectiveId, editing, onClose, onSaved,
}: {
  objectiveId: string;
  editing?: OkrKrNode | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [isPending, startTr] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  const isEdit = !!editing;
  const [title, setTitle]     = useState(editing?.title ?? "");
  const [source, setSource]   = useState<OkrKrSource>(editing?.source ?? "manual");
  const [unit, setUnit]       = useState<OkrKrUnit>(editing?.unit ?? "percent");
  const [autoMetric, setAuto] = useState(editing?.autoMetric ?? "");
  const [start, setStart]     = useState(editing ? String(editing.startValue) : "0");
  const [target, setTarget]   = useState(editing ? String(editing.targetValue) : "100");
  const [current, setCurr]    = useState(editing && editing.source === "manual" ? String(editing.currentValue) : "0");
  const [sortOrder, setSort]  = useState(editing ? String(editing.sortOrder) : "0");

  const isAuto   = source === "auto";
  const isBinary = !isAuto && unit === "binary";
  const metricDef = isAuto && autoMetric ? getAutoMetricDef(autoMetric) : undefined;

  function submit() {
    setError(null); setFe({});
    const payload = {
      title, source, sortOrder,
      unit: isAuto ? (metricDef?.unit ?? "percent") : unit,
      autoMetric: isAuto ? autoMetric : "",
      startValue: isBinary ? "0" : start,
      targetValue: isBinary ? "1" : target,
      // Гар (binary биш) үед л одоогийн утга; авто/binary — сервер жигдэлнэ
      currentValue: !isAuto && !isBinary ? current : undefined,
    };
    startTr(async () => {
      const res = isEdit
        ? await editKeyResult(editing!.id, payload)
        : await createKeyResult({ objectiveId, ...payload });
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
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Гол үр дүн засах" : "Гол үр дүн нэмэх"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <Field label="Гарчиг" error={fe.title}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Хэмжигдэхүүн" />
          </Field>

          <Field label="Эх сурвалж" error={fe.source}>
            <Select value={source} onValueChange={(v) => setSource(v as OkrKrSource)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {OKR_KR_SOURCE.map((s) => (
                  <SelectItem key={s} value={s}>{OKR_KR_SOURCE_LABELS[s]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {isAuto ? "Ахиц системээс автоматаар тооцогдоно (гараар шинэчлэхгүй)." : "Ахицыг гараар шинэчилнэ."}
            </p>
          </Field>

          {isAuto ? (
            <Field label="Автомат хэмжигдэхүүн" error={fe.autoMetric}>
              <Select value={autoMetric} onValueChange={setAuto}>
                <SelectTrigger><SelectValue placeholder="Сонгох" /></SelectTrigger>
                <SelectContent>
                  {AUTO_METRICS.map((mtc) => (
                    <SelectItem key={mtc.key} value={mtc.key}>{mtc.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {metricDef && <p className="text-xs text-muted-foreground">{metricDef.description}</p>}
            </Field>
          ) : (
            <Field label="Нэгж" error={fe.unit}>
              <Select value={unit} onValueChange={(v) => setUnit(v as OkrKrUnit)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {OKR_KR_UNIT.map((u) => (
                    <SelectItem key={u} value={u}>{OKR_KR_UNIT_LABELS[u]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          {!isBinary && (
            <div className={`grid gap-3 ${isAuto ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-3"}`}>
              <Field label="Эхлэл" error={fe.startValue}>
                <Input type="number" value={start} onChange={(e) => setStart(e.target.value)} />
              </Field>
              <Field label="Зорилт" error={fe.targetValue}>
                <Input type="number" value={target} onChange={(e) => setTarget(e.target.value)} />
              </Field>
              {!isAuto && (
                <Field label="Одоо" error={fe.currentValue}>
                  <Input type="number" value={current} onChange={(e) => setCurr(e.target.value)} />
                </Field>
              )}
            </div>
          )}
          {isBinary && (
            <p className="text-xs text-muted-foreground">Тийм/Үгүй хэмжигдэхүүн — эхлэл «Үгүй», зорилт «Тийм».</p>
          )}

          <Field label="Эрэмбэ" error={fe.sortOrder}>
            <Input type="number" value={sortOrder} onChange={(e) => setSort(e.target.value)} min={0} className="w-28" />
          </Field>

          <ErrorBox error={error} />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>Болих</Button>
          <Button onClick={submit} disabled={isPending || !title.trim() || (isAuto && !autoMetric)}>
            {isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Хадгалж байна...</> : isEdit ? "Хадгалах" : "Нэмэх"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Ахиц шинэчлэх (checkin) dialog ─────────────────────────────
export function CheckinDialog({
  kr, onClose, onSaved,
}: {
  kr: OkrKrNode;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [isPending, startTr] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const isBinary = kr.unit === "binary";

  const [value, setValue] = useState(isBinary ? String(kr.currentValue > 0 ? 1 : 0) : String(kr.currentValue));
  const [note, setNote]   = useState("");

  function submit() {
    setError(null);
    startTr(async () => {
      const res = await updateKeyResult({ keyResultId: kr.id, value, note });
      if (!res.ok) { setError(res.error); return; }
      onSaved();
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ахиц шинэчлэх</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
            <div className="font-medium text-foreground">{kr.title}</div>
            <div className="text-xs text-muted-foreground">
              Эхлэл: {formatKrValue(kr.startValue, kr.unit)} · Зорилт: {formatKrValue(kr.targetValue, kr.unit)}
            </div>
          </div>

          <Field label="Одоогийн утга">
            {isBinary ? (
              <Select value={value} onValueChange={setValue}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Үгүй</SelectItem>
                  <SelectItem value="1">Тийм</SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <Input type="number" value={value} onChange={(e) => setValue(e.target.value)} />
            )}
          </Field>

          <Field label="Тэмдэглэл (сонголтоор)">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          </Field>

          <ErrorBox error={error} />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>Болих</Button>
          <Button onClick={submit} disabled={isPending}>
            {isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Хадгалж байна...</> : "Шинэчлэх"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Checkin түүх dialog ────────────────────────────────────────
export function CheckinHistoryDialog({
  kr, onClose,
}: {
  kr: OkrKrNode;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof getKeyResultCheckins>> | null>(null);

  useEffect(() => {
    getKeyResultCheckins(kr.id).then(setRows);
  }, [kr.id]);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ахицын түүх — {kr.title}</DialogTitle>
        </DialogHeader>

        <div className="space-y-2 py-2">
          {rows == null ? (
            <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : !rows.ok ? (
            <p className="text-sm text-danger-emphasis">{rows.error}</p>
          ) : rows.data.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">Түүх алга.</p>
          ) : (
            <ul className="space-y-2">
              {rows.data.map((c) => (
                <li key={c.id} className="rounded-lg border border-border px-3 py-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">{formatKrValue(c.value, kr.unit)}</span>
                    <span className="text-xs text-muted-foreground">{formatDateTime(c.createdAt)}</span>
                  </div>
                  {c.note && <p className="mt-1 text-xs text-muted-foreground">{c.note}</p>}
                  {c.createdByName && <p className="mt-0.5 text-xs text-muted-foreground">— {c.createdByName}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Хаах</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
