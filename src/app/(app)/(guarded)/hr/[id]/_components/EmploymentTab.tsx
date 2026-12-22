"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Plus, Pencil, Trash2, Briefcase, Award, Clock, Building2, Loader2,
  CheckCircle2, ChevronRight, LogOut, Timer, RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel,
  SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog, FileAttachment, StatusBadge, type StatusVariant } from "@/components/shared";
import {
  upsertEmploymentHistory, deleteEmploymentHistory,
  upsertAppointment, deleteAppointment,
  terminateEmployment, transferAppointment, changePositionAppointment,
  startLeave, returnFromLeave,
  getOnLeaveCandidates,
} from "@/server/actions/employee-employment";
import type { AppointmentWithNames, SubstituteInfo } from "@/server/actions/employee-employment";
import {
  POSITION_CATEGORIES, POSITION_CATEGORY_LABELS, POSITION_CATEGORY_SHORT,
  POSITION_TYPES, POSITION_TYPE_LABELS,
  APPOINTMENT_TYPES, APPOINTMENT_TYPE_LABELS,
  APPOINTMENT_SUBTYPES, APPOINTMENT_SUBTYPE_LABELS,
  TERMINATION_TYPES, TERMINATION_TYPE_LABELS,
  LEAVE_TYPES, LEAVE_TYPE_LABELS,
  GOVERNMENT_CATEGORIES,
} from "@/db/schema/employee-employment";
import type { TerminationType, LeaveType } from "@/db/schema/employee-employment";
import { calcServiceDuration, type AppointmentRow } from "@/lib/utils/service-duration";
import { COVER_SUBTYPES, SUBSTITUTE_KIND_LABELS, coverLabel, isPrimarySubtype } from "@/lib/hr/appointment-subtype";
import type { EmploymentHistory, EmployeeLeave } from "@/db/schema";
import { UnitCombobox } from "@/components/shared/UnitCombobox";

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

type OrgUnitSimple  = { id: string; name: string };
type PositionSimple = { id: string; name: string; orgUnitId: string | null; positionType?: string | null };

type ActionType =
  | "terminate"
  | "leave"
  | "transfer"
  | "changePosition"
  | "returnFromLeave"
  | null;

interface Props {
  profileId:         string;
  profileStatus:     string;
  canWrite:          boolean;
  history:           EmploymentHistory[];
  appointments:      AppointmentWithNames[];
  activeLeave:       EmployeeLeave | null;
  activeSubstitutes: SubstituteInfo[];
  orgUnits:          OrgUnitSimple[];
  positionList:      PositionSimple[];
  orgName:           string;
}

// ─────────────────────────────────────────────────────────────
// Category / Type badge helpers
// ─────────────────────────────────────────────────────────────

const CAT_VARIANT: Record<string, StatusVariant> = {
  tut: "purple",
  tz:  "info",
  tt:  "warning",
  tu:  "success",
};
const APT_VARIANT: Record<string, StatusVariant> = {
  tomilgoo:   "info",
  tsol_olgoh: "warning",
  zereg_dev:  "success",
  shiljuuleg: "neutral",
};

// ─────────────────────────────────────────────────────────────
// Inline combobox — type or pick from suggestions
// ─────────────────────────────────────────────────────────────

function InlineCombobox({
  value,
  onChange,
  suggestions,
  placeholder,
  onSelectSuggestion,
}: {
  value: string;
  onChange: (v: string) => void;
  suggestions: string[];
  placeholder?: string;
  onSelectSuggestion?: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const visible = open
    ? (value.trim()
        ? suggestions.filter(s => s.toLowerCase().includes(value.toLowerCase()))
        : suggestions
      ).slice(0, 8)
    : [];

  return (
    <div ref={ref} className="relative">
      <Input
        value={value}
        onChange={e => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
      />
      {visible.length > 0 && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-md">
          {visible.map(s => (
            <button
              key={s}
              type="button"
              className="w-full px-3 py-2 text-left text-sm transition-colors hover:bg-muted"
              onMouseDown={e => {
                e.preventDefault();
                onChange(s);
                onSelectSuggestion?.(s);
                setOpen(false);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Employment History Dialog
// ─────────────────────────────────────────────────────────────

type HistFields = {
  id?: string;
  organizationName: string;
  unitName: string;
  positionName: string;
  positionCategory: string;
  positionType: string;
  startDate: string;
  startOrderNo: string;
  endDate: string;
  endOrderNo: string;
  reason: string;
  isInternal: boolean;
  orderFileUrl: string;
};

const emptyHist = (): HistFields => ({
  organizationName: "", unitName: "", positionName: "",
  positionCategory: "", positionType: "",
  startDate: "", startOrderNo: "",
  endDate: "", endOrderNo: "",
  reason: "", isInternal: true,
  orderFileUrl: "",
});

function HistoryDialog({
  open, onClose, profileId, orgName, orgUnits, positionList, initial,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  orgName: string;
  orgUnits: OrgUnitSimple[];
  positionList: PositionSimple[];
  initial?: EmploymentHistory | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [positionFromList, setPositionFromList] = useState(false);

  const makeFields = (src?: EmploymentHistory | null): HistFields => {
    if (src) {
      return {
        id:               src.id,
        organizationName: src.isInternal ? orgName : src.organizationName,
        unitName:         src.unitName ?? "",
        positionName:     src.positionName,
        positionCategory: src.positionCategory ?? "",
        positionType:     src.positionType ?? "",
        startDate:        src.startDate ?? "",
        startOrderNo:     src.startOrderNo ?? "",
        endDate:          src.endDate ?? "",
        endOrderNo:       src.endOrderNo ?? "",
        reason:           src.reason ?? "",
        isInternal:       src.isInternal,
        orderFileUrl:     src.orderFileUrl ?? "",
      };
    }
    return { ...emptyHist(), organizationName: orgName };
  };

  const [fields, setFields] = useState<HistFields>(() => makeFields(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});

  function set(k: keyof HistFields, v: string | boolean) {
    setFields(f => ({ ...f, [k]: v }));
    setErrors(e => { const n = { ...e }; delete n[k]; return n; });
  }

  function handleIsInternalToggle(internal: boolean) {
    setPositionFromList(false);
    setFields(f => ({
      ...f,
      isInternal:       internal,
      organizationName: internal ? orgName : "",
      ...(internal ? { positionCategory: "", positionType: "" } : {}),
    }));
  }

  function handleClose() {
    setFields(makeFields(initial));
    setErrors({});
    setPositionFromList(false);
    onClose();
  }

  function handleSubmit() {
    startTransition(async () => {
      const result = await upsertEmploymentHistory(profileId, fields);
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success(initial ? "Засварлалт хадгалагдлаа." : "Ажлын түүх нэмэгдлээ.");
      router.refresh();
      handleClose();
    });
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? "Ажлын түүх засах" : "Ажлын түүх нэмэх"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Байгуулагын төрөл сонголт */}
          <div className="flex overflow-hidden rounded-lg border border-border text-sm font-medium">
            <button
              type="button"
              onClick={() => handleIsInternalToggle(true)}
              className={`flex-1 px-3 py-2 transition-colors ${fields.isInternal ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted/50"}`}
            >
              Одоогийн байгуулага
            </button>
            <button
              type="button"
              onClick={() => handleIsInternalToggle(false)}
              className={`flex-1 border-l border-border px-3 py-2 transition-colors ${!fields.isInternal ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted/50"}`}
            >
              Өөр байгуулага
            </button>
          </div>

          {/* Байгуулагын нэр */}
          <div className="space-y-1.5">
            <Label>
              Байгуулагын нэр
              {!fields.isInternal && <span className="ml-1 text-danger-emphasis">*</span>}
            </Label>
            {fields.isInternal ? (
              <Input value={orgName} disabled className="bg-muted/30 opacity-70" />
            ) : (
              <>
                <Input
                  value={fields.organizationName}
                  onChange={e => set("organizationName", e.target.value)}
                  placeholder="Байгуулагын нэр"
                />
                {errors.organizationName && <p className="text-xs text-danger-emphasis">{errors.organizationName}</p>}
              </>
            )}
          </div>

          {/* Нэгжийн нэр */}
          <div className="space-y-1.5">
            <Label>Нэгжийн нэр</Label>
            {fields.isInternal ? (
              <InlineCombobox
                value={fields.unitName}
                onChange={v => set("unitName", v)}
                suggestions={orgUnits.map(u => u.name)}
                placeholder="Нэгж сонгох эсвэл оруулах"
              />
            ) : (
              <Input
                value={fields.unitName}
                onChange={e => set("unitName", e.target.value)}
                placeholder="Нэгж, хэлтэс"
              />
            )}
          </div>

          {/* Албан тушаалын нэр */}
          <div className="space-y-1.5">
            <Label>Албан тушаалын нэр <span className="text-danger-emphasis">*</span></Label>
            {fields.isInternal ? (
              <InlineCombobox
                value={fields.positionName}
                onChange={v => {
                  set("positionName", v);
                  setPositionFromList(false);
                }}
                suggestions={positionList.map(p => p.name)}
                placeholder="Тушаал сонгох эсвэл оруулах"
                onSelectSuggestion={name => {
                  const pos = positionList.find(p => p.name === name);
                  set("positionType", pos?.positionType ?? "");
                  setPositionFromList(true);
                }}
              />
            ) : (
              <Input
                value={fields.positionName}
                onChange={e => set("positionName", e.target.value)}
                placeholder="Албан тушаалын нэр"
              />
            )}
            {errors.positionName && <p className="text-xs text-danger-emphasis">{errors.positionName}</p>}
          </div>

          {/* Ангилал / Төрөл */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Ангилал</Label>
              {fields.isInternal ? (
                <Select value={fields.positionCategory || "__none__"} disabled>
                  <SelectTrigger className="opacity-60"><SelectValue placeholder="—" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— Ангилалгүй —</SelectItem>
                    {POSITION_CATEGORIES.map(c => (
                      <SelectItem key={c} value={c}>{POSITION_CATEGORY_LABELS[c]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Select value={fields.positionCategory || "__none__"} onValueChange={v => set("positionCategory", v === "__none__" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Ангилал сонгох" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— Ангилалгүй —</SelectItem>
                    <SelectGroup>
                      <SelectLabel className="text-xs text-muted-foreground">Төрийн алба</SelectLabel>
                      {POSITION_CATEGORIES.filter(c => GOVERNMENT_CATEGORIES.has(c)).map(c => (
                        <SelectItem key={c} value={c}>{POSITION_CATEGORY_LABELS[c]}</SelectItem>
                      ))}
                    </SelectGroup>
                    <SelectGroup>
                      <SelectLabel className="text-xs text-muted-foreground">Бусад байгуулага</SelectLabel>
                      {POSITION_CATEGORIES.filter(c => !GOVERNMENT_CATEGORIES.has(c)).map(c => (
                        <SelectItem key={c} value={c}>{POSITION_CATEGORY_LABELS[c]}</SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
              {fields.isInternal && <p className="text-xs text-muted-foreground">Байгуулагаас автомат</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Төрөл</Label>
              {fields.isInternal && positionFromList ? (
                <>
                  <Select value={fields.positionType || "__none__"} disabled>
                    <SelectTrigger className="opacity-60"><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                      {POSITION_TYPES.map(t => (
                        <SelectItem key={t} value={t}>{POSITION_TYPE_LABELS[t]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Тушаалаас автомат</p>
                </>
              ) : (
                <Select value={fields.positionType || "__none__"} onValueChange={v => set("positionType", v === "__none__" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Төрөл сонгох" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                    {POSITION_TYPES.map(t => (
                      <SelectItem key={t} value={t}>{POSITION_TYPE_LABELS[t]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Эхлэх огноо <span className="text-danger-emphasis">*</span></Label>
              <Input type="date" value={fields.startDate} onChange={e => set("startDate", e.target.value)} />
              {errors.startDate && <p className="text-xs text-danger-emphasis">{errors.startDate}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Эхлэх тушаал №</Label>
              <Input value={fields.startOrderNo} onChange={e => set("startOrderNo", e.target.value)} placeholder="Тушаалын дугаар" />
            </div>
            <div className="space-y-1.5">
              <Label>Дуусах огноо</Label>
              <Input type="date" value={fields.endDate} onChange={e => set("endDate", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Дуусгавар тушаал №</Label>
              <Input value={fields.endOrderNo} onChange={e => set("endOrderNo", e.target.value)} placeholder="Тушаалын дугаар" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Үндэслэл / шалтгаан</Label>
            <Textarea value={fields.reason} onChange={e => set("reason", e.target.value)} placeholder="Гарсан шалтгаан, үндэслэл..." rows={2} />
          </div>

          <div className="space-y-1.5">
            <Label>Тушаалын файл</Label>
            <FileAttachment value={fields.orderFileUrl || null} onChange={url => set("orderFileUrl", url ?? "")} folder="hr-docs" label="Тушаал хавсаргах" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isPending}>Болих</Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Хадгалах
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────
// Appointment Dialog
// ─────────────────────────────────────────────────────────────

// Орлох томилгооны дэд төрлүүд
// Subtypes that stand in for a person ("Хэний оронд" applies) — Q-37
function isSecondarySubtype(s: string) { return (COVER_SUBTYPES as readonly string[]).includes(s); }

type AptFields = {
  id?: string;
  appointmentSubtype: string;
  orgUnitId: string;
  positionId: string;
  coversUserId: string;
  rankOrTitle: string;
  appointedDate: string;
  orderNo: string;
  orderFileUrl: string;
  endDate: string;
};

const emptyApt = (): AptFields => ({
  appointmentSubtype: "",
  orgUnitId: "", positionId: "", coversUserId: "",
  rankOrTitle: "", appointedDate: "", orderNo: "",
  orderFileUrl: "", endDate: "",
});

function AppointmentDialog({
  open, onClose, profileId, initial, orgUnits, positionList, hasOtherPrimary,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  initial?: AppointmentWithNames | null;
  orgUnits: OrgUnitSimple[];
  positionList: PositionSimple[];
  /** Another current appointment of this person is a primary one. */
  hasOtherPrimary: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransitionFn] = useTransition();
  const [fields, setFields] = useState<AptFields>(() =>
    initial
      ? {
          id:                 initial.id,
          appointmentSubtype: initial.appointmentSubtype ?? "",
          orgUnitId:          initial.orgUnitId ?? "",
          positionId:         initial.positionId ?? "",
          coversUserId:       initial.coversUserId ?? "",
          rankOrTitle:        initial.rankOrTitle ?? "",
          appointedDate:      initial.appointedDate ?? "",
          orderNo:            initial.orderNo ?? "",
          orderFileUrl:       initial.orderFileUrl ?? "",
          endDate:            initial.endDate ?? "",
        }
      : emptyApt(),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [candidates, setCandidates] = useState<{ profileId: string; lastName: string; firstName: string }[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [warnNoPrimary, setWarnNoPrimary] = useState(false);

  async function loadCandidates(orgUnitId: string, positionId: string) {
    if (!orgUnitId || !positionId) { setCandidates([]); return; }
    setLoadingCandidates(true);
    try {
      const rows = await getOnLeaveCandidates(profileId, orgUnitId, positionId);
      setCandidates(rows);
    } finally {
      setLoadingCandidates(false);
    }
  }

  function set(k: keyof AptFields, v: string | boolean) {
    setFields(f => {
      const next = { ...f, [k]: v };
      // Орлох биш болвол coversUserId цэвэрлэ
      if (k === "appointmentSubtype" && !isSecondarySubtype(String(v))) {
        next.coversUserId = "";
        setCandidates([]);
      }
      return next;
    });
    setErrors(e => { const n = { ...e }; delete n[k]; return n; });
  }

  function handleUnitChange(v: string) {
    const unitId = v === "__none__" ? "" : v;
    setFields(f => {
      const newF = { ...f, orgUnitId: unitId };
      if (unitId && f.positionId) {
        const pos = positionList.find(p => p.id === f.positionId);
        if (pos && pos.orgUnitId && pos.orgUnitId !== unitId) newF.positionId = "";
      }
      if (!unitId && f.positionId) {
        const pos = positionList.find(p => p.id === f.positionId);
        if (pos?.orgUnitId) newF.positionId = "";
      }
      newF.coversUserId = "";
      return newF;
    });
    setErrors(e => { const n = { ...e }; delete n.orgUnitId; return n; });
    setTimeout(() => {
      setFields(cur => {
        if (isSecondarySubtype(cur.appointmentSubtype) && unitId && cur.positionId) {
          loadCandidates(unitId, cur.positionId);
        } else {
          setCandidates([]);
        }
        return cur;
      });
    }, 0);
  }

  function handlePositionChange(v: string) {
    const posId = v === "__none__" ? "" : v;
    const pos = posId ? positionList.find(p => p.id === posId) : null;
    setFields(f => ({
      ...f,
      positionId: posId,
      orgUnitId: pos?.orgUnitId ?? f.orgUnitId,
      coversUserId: "",
    }));
    setErrors(e => { const n = { ...e }; delete n.positionId; return n; });
    setTimeout(() => {
      setFields(cur => {
        if (isSecondarySubtype(cur.appointmentSubtype) && cur.orgUnitId && posId) {
          loadCandidates(cur.orgUnitId, posId);
        } else {
          setCandidates([]);
        }
        return cur;
      });
    }, 0);
  }

  function handleClose() {
    setFields(initial ? {
      id:                 initial.id,
      appointmentSubtype: initial.appointmentSubtype ?? "",
      orgUnitId:          initial.orgUnitId ?? "",
      positionId:         initial.positionId ?? "",
      coversUserId:       initial.coversUserId ?? "",
      rankOrTitle:        initial.rankOrTitle ?? "",
      appointedDate:      initial.appointedDate ?? "",
      orderFileUrl:       initial.orderFileUrl ?? "",
      orderNo:            initial.orderNo ?? "",
      endDate:            initial.endDate ?? "",
    } : emptyApt());
    setErrors({});
    setCandidates([]);
    onClose();
  }

  // havsran / tur_orlon never set the person's unit; without a primary appointment they show as
  // «Томилгоогүй» in /users and stay out of the work schedule.
  function handleSubmit() {
    if (!hasOtherPrimary && !isPrimarySubtype(fields.appointmentSubtype)) setWarnNoPrimary(true);
    else save(fields.appointmentSubtype);
  }

  function save(subtype: string) {
    startTransitionFn(async () => {
      const result = await upsertAppointment(profileId, {
        ...fields,
        appointmentSubtype: subtype,
        appointmentType: "tomilgoo",
        isCurrent: true,
        orgUnitId:    fields.orgUnitId    || undefined,
        positionId:   fields.positionId   || undefined,
        coversUserId: isSecondarySubtype(subtype) && fields.coversUserId
          ? fields.coversUserId
          : undefined,
      });
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success(initial ? "Засварлалт хадгалагдлаа." : "Томилгоо/цол нэмэгдлээ.");
      router.refresh();
      handleClose();
    });
  }

  const showCoveredBy = isSecondarySubtype(fields.appointmentSubtype);
  const filteredPositions = fields.orgUnitId
    ? positionList.filter(p => !p.orgUnitId || p.orgUnitId === fields.orgUnitId)
    : positionList;
  const filteredUnits = (() => {
    if (!fields.positionId) return orgUnits;
    const pos = positionList.find(p => p.id === fields.positionId);
    return pos?.orgUnitId ? orgUnits.filter(u => u.id === pos.orgUnitId) : orgUnits;
  })();

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? "Томилгоо засах" : "Томилгоо нэмэх"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Томилгооны хэлбэр</Label>
            <Select
              value={fields.appointmentSubtype || "__none__"}
              onValueChange={v => set("appointmentSubtype", v === "__none__" ? "" : v)}
            >
              <SelectTrigger><SelectValue placeholder="Хэлбэр сонгох" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                {APPOINTMENT_SUBTYPES.map(s => (
                  <SelectItem key={s} value={s}>{APPOINTMENT_SUBTYPE_LABELS[s]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="assign-unit">Нэгж</Label>
              {/* U-06: searchable */}
              <UnitCombobox
                id="assign-unit"
                block
                units={filteredUnits}
                value={fields.orgUnitId || undefined}
                onChange={(v) => handleUnitChange(v ?? "__none__")}
                allLabel="— Тодорхойгүй —"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-position">Албан тушаал</Label>
              <UnitCombobox
                id="assign-position"
                block
                units={filteredPositions}
                value={fields.positionId || undefined}
                onChange={(v) => handlePositionChange(v ?? "__none__")}
                allLabel="— Тодорхойгүй —"
                searchPlaceholder="Албан тушаал хайх…"
                emptyText="Албан тушаал олдсонгүй"
              />
            </div>
          </div>

          {/* Хэний оронд — орлох томилгооны дэд төрөлд л гарна */}
          {showCoveredBy && (
            <div className="space-y-1.5">
              <Label>Хэний оронд</Label>
              {loadingCandidates ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Чөлөөтэй ажилтнуудыг хайж байна...
                </div>
              ) : (
                <Select
                  value={fields.coversUserId || "__none__"}
                  onValueChange={v => set("coversUserId", v === "__none__" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Сонгох (заавал биш)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— Сул орон тоо (тодорхой хүний оронд биш) —</SelectItem>
                    {candidates.map(c => (
                      <SelectItem key={c.profileId} value={c.profileId}>
                        {c.lastName} {c.firstName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {!loadingCandidates && candidates.length === 0 && fields.orgUnitId && fields.positionId && (
                <p className="text-xs text-muted-foreground">
                  Энэ нэгж/тушаалд чөлөөтэй ажилтан байхгүй байна.
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Зэрэг дэв / цол</Label>
            <Input value={fields.rankOrTitle} onChange={e => set("rankOrTitle", e.target.value)} placeholder="Жишээ: II зэрэг, Дэслэгч..." />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Тушаалын огноо <span className="text-danger-emphasis">*</span></Label>
              <Input type="date" value={fields.appointedDate} onChange={e => set("appointedDate", e.target.value)} />
              {errors.appointedDate && <p className="text-xs text-danger-emphasis">{errors.appointedDate}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Тушаалын дугаар</Label>
              <Input value={fields.orderNo} onChange={e => set("orderNo", e.target.value)} placeholder="№" />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>
                Дуусах огноо
                <span className="ml-1.5 text-xs text-muted-foreground">(хоосон үлдвэл хугацаагүй)</span>
              </Label>
              <Input type="date" value={fields.endDate} onChange={e => set("endDate", e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Тушаалын файл</Label>
            <FileAttachment value={fields.orderFileUrl || null} onChange={url => set("orderFileUrl", url ?? "")} folder="hr-docs" label="Тушаал хавсаргах" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isPending}>Болих</Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Хадгалах
          </Button>
        </DialogFooter>

        <ConfirmDialog
          open={warnNoPrimary}
          onOpenChange={setWarnNoPrimary}
          title="Үндсэн томилгоо алга"
          description={`Энэ ажилтанд үндсэн томилгоо алга. «${APPOINTMENT_SUBTYPE_LABELS[fields.appointmentSubtype as keyof typeof APPOINTMENT_SUBTYPE_LABELS]}» томилгоо дангаараа бол «Хэрэглэгчид» хуудсанд томилгоогүй гэж харагдаж, цагийн хуваарьт орохгүй байж болно.`}
          cancelLabel="Буцах"
          confirmLabel={fields.appointmentSubtype === "tur_orlon" ? "«Хүний оронд түр» болгож хадгалах" : "Хэвээр хадгалах"}
          onConfirm={() => save(fields.appointmentSubtype === "tur_orlon" ? "hunii_oron_tur" : fields.appointmentSubtype)}
        >
          {fields.appointmentSubtype === "tur_orlon" && (
            <div className="space-y-3 text-sm text-foreground">
              <p>Эзгүй ажилтны оронд шинээр ажилд орсон бол «Хүний оронд түр» хэлбэрийг сонгоно.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => { setWarnNoPrimary(false); save("tur_orlon"); }}>
                Хэвээр хадгалах
              </Button>
            </div>
          )}
        </ConfirmDialog>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────
// Duration card
// ─────────────────────────────────────────────────────────────

function DurationCard({
  history, appointments,
}: {
  history:      EmploymentHistory[];
  appointments: AppointmentRow[];
}) {
  const dur = calcServiceDuration(
    history.map(h => ({
      startDate:        h.startDate,
      endDate:          h.endDate,
      isCurrent:        h.isCurrent,
      isInternal:       h.isInternal,
      positionCategory: h.positionCategory,
    })),
    appointments,
  );

  return (
    <div className="rounded-xl border border-border bg-muted/30 p-4">
      <div className="mb-2 flex items-center gap-2">
        <Clock className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-medium text-foreground">Ажилласан хугацаа</span>
      </div>
      <div className="flex flex-wrap gap-3">
        {[
          { label: "Нийт ажилласан",  value: dur.totalServiceLabel,  always: true },
          { label: "Байгуулагад",      value: dur.orgServiceLabel,    always: true },
          { label: "Төрийн алба нийт", value: dur.publicServiceLabel, always: false, months: dur.publicServiceMonths },
          { label: "Бусад",            value: dur.otherServiceLabel,  always: false, months: dur.otherServiceMonths },
        ]
          .filter(c => c.always || (c.months ?? 0) > 0)
          .map(c => (
            <div key={c.label} className="flex-1 basis-36 rounded-lg border border-border bg-background p-3">
              <p className="text-xs text-muted-foreground">{c.label}</p>
              <p className="mt-1 text-lg font-semibold text-foreground">{c.value}</p>
            </div>
          ))
        }
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// History list item
// ─────────────────────────────────────────────────────────────

const TTL = TERMINATION_TYPE_LABELS;

function HistoryItem({
  row, canWrite, onEdit, onDelete,
}: {
  row: EmploymentHistory;
  canWrite: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className={`relative rounded-lg border p-4 transition-colors ${
      row.isCurrent ? "border-primary/40 bg-primary/5" : "border-border bg-card"
    }`}>
      {row.isCurrent && (
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
          <CheckCircle2 className="h-3 w-3" />
          Одоогийн
        </span>
      )}
      <div className="pr-20">
        <p className="font-medium text-foreground">{row.positionName}</p>
        <div className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
          <Building2 className="h-3.5 w-3.5 flex-shrink-0" />
          <span>{row.organizationName}{row.unitName ? ` · ${row.unitName}` : ""}</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {row.positionCategory && (
            <StatusBadge
              variant={CAT_VARIANT[row.positionCategory] ?? "neutral"}
              label={POSITION_CATEGORY_SHORT[row.positionCategory as keyof typeof POSITION_CATEGORY_SHORT] ?? row.positionCategory}
            />
          )}
          {row.positionType && (
            <StatusBadge
              variant="neutral"
              label={POSITION_TYPE_LABELS[row.positionType as keyof typeof POSITION_TYPE_LABELS] ?? row.positionType}
            />
          )}
          {row.terminationType && (
            <StatusBadge
              variant="neutral"
              label={TTL[row.terminationType as TerminationType] ?? row.terminationType}
            />
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {row.startDate ?? "—"}
          {" "}<ChevronRight className="inline h-3 w-3" />{" "}
          {row.isCurrent ? "Одоо" : (row.endDate ?? "—")}
          {row.startOrderNo && <span className="ml-2 opacity-70">№ {row.startOrderNo}</span>}
        </p>
        {row.reason && (
          <p className="mt-1 text-xs text-muted-foreground opacity-80">{row.reason}</p>
        )}
      </div>
      {canWrite && (
        <div className="absolute bottom-3 right-3 flex gap-1">
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7 text-danger-emphasis hover:text-danger-emphasis" onClick={onDelete}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Appointment list item
// ─────────────────────────────────────────────────────────────

function AppointmentItem({
  row, canWrite, profileStatus, onEdit, onDelete, onAction,
}: {
  row: AppointmentWithNames;
  canWrite: boolean;
  profileStatus: string;
  onEdit: () => void;
  onDelete: () => void;
  onAction?: () => void;
}) {
  const unitName = row.unitName ?? null;
  const posName  = row.positionName ?? null;

  return (
    <div className={`relative rounded-lg border p-4 transition-colors ${
      row.isCurrent ? "border-primary/40 bg-primary/5" : "border-border bg-card"
    }`}>
      {row.isCurrent && (
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
          <CheckCircle2 className="h-3 w-3" />
          {profileStatus === "on_leave" ? "Чөлөөтэй" : "Одоогийн"}
        </span>
      )}
      <div className="pr-20">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            variant={APT_VARIANT[row.appointmentType] ?? "neutral"}
            label={APPOINTMENT_TYPE_LABELS[row.appointmentType as keyof typeof APPOINTMENT_TYPE_LABELS] ?? row.appointmentType}
          />
          {row.appointmentSubtype && (
            <StatusBadge
              variant="neutral"
              label={APPOINTMENT_SUBTYPE_LABELS[row.appointmentSubtype as keyof typeof APPOINTMENT_SUBTYPE_LABELS] ?? row.appointmentSubtype}
            />
          )}
          {row.rankOrTitle && (
            <span className="text-sm font-medium text-foreground">{row.rankOrTitle}</span>
          )}
        </div>
        {(unitName || posName) && (
          <p className="mt-1 text-sm text-muted-foreground">
            {[posName, unitName].filter(Boolean).join(" · ")}
          </p>
        )}
        {row.coversUserId && (() => {
          // HR-007 / U-13: label by subtype — havsran is not "…-ийн оронд"
          const label = coverLabel(row.appointmentSubtype, [row.coversUserLastName, row.coversUserFirstName].filter(Boolean).join(" "));
          return label ? <p className="mt-0.5 text-xs text-info">{label}</p> : null;
        })()}
        <p className="mt-1.5 text-xs text-muted-foreground">
          {row.appointedDate ?? "—"}
          {" "}<ChevronRight className="inline h-3 w-3" />{" "}
          {row.isCurrent
            ? <span className="text-primary font-medium">Хугацаагүй</span>
            : (row.endDate ?? <span className="italic">Хугацаагүй</span>)
          }
          {row.orderNo && <span className="ml-2 opacity-70">· № {row.orderNo}</span>}
        </p>
      </div>
      {canWrite && (
        <div className="absolute bottom-3 right-3 flex items-center gap-1">
          {row.isCurrent && onAction && (
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={onAction}>
              Үйлдэл ▾
            </Button>
          )}
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onEdit} aria-label="Томилгоо засах">
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7 text-danger-emphasis hover:text-danger-emphasis" onClick={onDelete} aria-label="Томилгоо устгах">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Terminate Dialog (Гарах — 4 төрөл)
// ─────────────────────────────────────────────────────────────

function TerminateDialog({
  open, onClose, profileId, appointment, terminationType,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  appointment: AppointmentWithNames;
  terminationType: TerminationType;
}) {
  const router = useRouter();
  const [isPending, startTransitionFn] = useTransition();
  const [endDate, setEndDate] = useState("");
  const [endOrderNo, setEndOrderNo] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleClose() {
    setEndDate(""); setEndOrderNo(""); setReason(""); setErrors({});
    onClose();
  }

  function handleSubmit() {
    startTransitionFn(async () => {
      const result = await terminateEmployment(profileId, {
        appointmentId: appointment.id,
        terminationType, endDate, endOrderNo, reason,
      });
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success(`${TERMINATION_TYPE_LABELS[terminationType]} бүртгэгдлээ. Ажилтан архивт шилжлээ.`);
      router.refresh();
      handleClose();
    });
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <LogOut className="h-4 w-4 text-danger-emphasis" />
            {TERMINATION_TYPE_LABELS[terminationType]}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <p className="font-medium text-foreground">{appointment.positionName ?? "Томилгоо"}</p>
            {appointment.unitName && <p className="mt-0.5 text-muted-foreground">{appointment.unitName}</p>}
            <p className="mt-0.5 text-xs text-muted-foreground">
              {appointment.appointedDate ?? "—"} <ChevronRight className="inline h-3 w-3" /> Одоо
            </p>
          </div>
          <p className="text-xs text-muted-foreground bg-warning-subtle border border-warning/30 rounded-md px-3 py-2">
            Энэ үйлдэл ажилтаны профайлыг <strong>Архив</strong> төлөвт шилжүүлнэ.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Огноо <span className="text-danger-emphasis">*</span></Label>
              <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
              {errors.endDate && <p className="text-xs text-danger-emphasis">{errors.endDate}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Тушаалын дугаар</Label>
              <Input value={endOrderNo} onChange={e => setEndOrderNo(e.target.value)} placeholder="№" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Шалтгаан</Label>
            <Textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} placeholder="Шалтгаан, үндэслэл..." />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isPending}>Болих</Button>
          <Button variant="destructive" onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Баталгаажуулах
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────
// Start Leave Dialog (Түр чөлөө — 5 төрөл)
// ─────────────────────────────────────────────────────────────

function StartLeaveDialog({
  open, onClose, profileId, appointment, leaveType,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  appointment: AppointmentWithNames;
  leaveType: LeaveType;
}) {
  const router = useRouter();
  const [isPending, startTransitionFn] = useTransition();
  const [startDate, setStartDate] = useState("");
  const [expectedEndDate, setExpectedEndDate] = useState("");
  const [orderNo, setOrderNo] = useState("");
  const [orderDate, setOrderDate] = useState("");
  const [orderFileUrl, setOrderFileUrl] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleClose() {
    setStartDate(""); setExpectedEndDate(""); setOrderNo(""); setOrderDate("");
    setOrderFileUrl(""); setReason(""); setErrors({});
    onClose();
  }

  function handleSubmit() {
    startTransitionFn(async () => {
      const result = await startLeave(profileId, {
        appointmentId: appointment.id,
        leaveType, startDate, expectedEndDate, orderNo, orderDate, orderFileUrl, reason,
      });
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success(`${LEAVE_TYPE_LABELS[leaveType]} бүртгэгдлээ.`);
      router.refresh();
      handleClose();
    });
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Timer className="h-4 w-4 text-warning" />
            {LEAVE_TYPE_LABELS[leaveType]}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <p className="font-medium text-foreground">{appointment.positionName ?? "Томилгоо"}</p>
            {appointment.unitName && <p className="mt-0.5 text-muted-foreground">{appointment.unitName}</p>}
          </div>
          <p className="text-xs text-muted-foreground bg-info-subtle border border-info/30 rounded-md px-3 py-2">
            Ажилтаны томилгоо хэвээр хадгалагдана. Профайл <strong>Чөлөөтэй</strong> төлөвт шилжинэ.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Чөлөө эхлэх огноо <span className="text-danger-emphasis">*</span></Label>
              <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
              {errors.startDate && <p className="text-xs text-danger-emphasis">{errors.startDate}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Дуусах огноо (төлөвлөсөн)</Label>
              <Input type="date" value={expectedEndDate} onChange={e => setExpectedEndDate(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Тушаалын дугаар</Label>
              <Input value={orderNo} onChange={e => setOrderNo(e.target.value)} placeholder="№" />
            </div>
            <div className="space-y-1.5">
              <Label>Тушаалын огноо</Label>
              <Input type="date" value={orderDate} onChange={e => setOrderDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Шалтгаан / тэмдэглэл</Label>
            <Textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} placeholder="Шалтгаан..." />
          </div>
          <div className="space-y-1.5">
            <Label>Тушаалын файл</Label>
            <FileAttachment value={orderFileUrl || null} onChange={url => setOrderFileUrl(url ?? "")} folder="hr-docs" label="Тушаал хавсаргах" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isPending}>Болих</Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Баталгаажуулах
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────
// Return From Leave Dialog
// ─────────────────────────────────────────────────────────────

function ReturnFromLeaveDialog({
  open, onClose, profileId, activeLeave, activeSubstitutes,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  activeLeave: EmployeeLeave;
  activeSubstitutes: SubstituteInfo[];
}) {
  const router = useRouter();
  const [isPending, startTransitionFn] = useTransition();
  const [actualEndDate, setActualEndDate] = useState("");
  const [orderNo, setOrderNo] = useState("");
  const [terminateSubApptId, setTerminateSubApptId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleClose() {
    setActualEndDate(""); setOrderNo(""); setTerminateSubApptId(""); setErrors({});
    onClose();
  }

  function handleSubmit() {
    startTransitionFn(async () => {
      const result = await returnFromLeave(profileId, {
        leaveId: activeLeave.id,
        actualEndDate,
        orderNo,
        terminateSubstituteApptId: terminateSubApptId || undefined,
      });
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success("Ажилтан ажилдаа эргэн орлоо. Бүртгэл шинэчлэгдлээ.");
      router.refresh();
      handleClose();
    });
  }

  const leaveLabel = LEAVE_TYPE_LABELS[activeLeave.leaveType as LeaveType] ?? activeLeave.leaveType;

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-success" />
            Чөлөөнөөс эргэн орох
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <p className="font-medium text-foreground">{leaveLabel}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Эхэлсэн: {activeLeave.startDate ?? "—"}
              {activeLeave.expectedEndDate && ` · Төлөвлөсөн: ${activeLeave.expectedEndDate}`}
            </p>
          </div>

          {/* Идэвхтэй орлогч байвал харуулна */}
          {activeSubstitutes.length > 0 && (
            <div className="rounded-lg border border-info/30 bg-info-subtle p-3">
              <p className="text-xs font-semibold text-info-emphasis mb-2">
                Орлогч томилгоо идэвхтэй байна
              </p>
              {activeSubstitutes.map(s => (
                <div key={s.appointmentId} className="flex items-center gap-2">
                  <Checkbox
                    id={`sub-${s.appointmentId}`}
                    checked={terminateSubApptId === s.appointmentId}
                    onCheckedChange={v => setTerminateSubApptId(v ? s.appointmentId : "")}
                  />
                  <Label
                    htmlFor={`sub-${s.appointmentId}`}
                    className="font-normal cursor-pointer text-sm"
                  >
                    <span className="font-medium">{s.substituteLastName} {s.substituteFirstName}</span>
                    {s.subtype && SUBSTITUTE_KIND_LABELS[s.subtype] ? ` (${SUBSTITUTE_KIND_LABELS[s.subtype]})` : ""}-н орлох томилгоог дуусгах
                  </Label>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Буцах огноо <span className="text-danger-emphasis">*</span></Label>
              <Input type="date" value={actualEndDate} onChange={e => setActualEndDate(e.target.value)} />
              {errors.actualEndDate && <p className="text-xs text-danger-emphasis">{errors.actualEndDate}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Тушаалын дугаар</Label>
              <Input value={orderNo} onChange={e => setOrderNo(e.target.value)} placeholder="№" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isPending}>Болих</Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Эргэн орлоо
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────
// Transfer Dialog
// ─────────────────────────────────────────────────────────────

function TransferDialog({
  open, onClose, profileId, appointment, orgUnits, positionList,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  appointment: AppointmentWithNames;
  orgUnits: OrgUnitSimple[];
  positionList: PositionSimple[];
}) {
  const router = useRouter();
  const [isPending, startTransitionFn] = useTransition();
  const [endDate, setEndDate] = useState("");
  const [endOrderNo, setEndOrderNo] = useState("");
  const [newOrgUnitId, setNewOrgUnitId] = useState("");
  const [newPositionId, setNewPositionId] = useState("");
  const [newAppointedDate, setNewAppointedDate] = useState("");
  const [newOrderNo, setNewOrderNo] = useState("");
  const [newSubtype, setNewSubtype] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleClose() {
    setEndDate(""); setEndOrderNo(""); setNewOrgUnitId(""); setNewPositionId("");
    setNewAppointedDate(""); setNewOrderNo(""); setNewSubtype(""); setErrors({});
    onClose();
  }

  const filteredPositions = newOrgUnitId
    ? positionList.filter(p => !p.orgUnitId || p.orgUnitId === newOrgUnitId)
    : positionList;

  function handleSubmit() {
    startTransitionFn(async () => {
      const result = await transferAppointment(profileId, {
        appointmentId: appointment.id,
        endDate, endOrderNo, newOrgUnitId, newPositionId,
        newAppointedDate, newOrderNo, newSubtype,
      });
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success("Шилжүүлэг хийгдлээ. Ажлын түүхэд бичигдлээ.");
      router.refresh();
      handleClose();
    });
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ажилтан шилжүүлэх</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <p className="font-medium text-foreground">{appointment.positionName ?? "Томилгоо"}</p>
            {appointment.unitName && <p className="mt-0.5 text-muted-foreground">{appointment.unitName}</p>}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Хуучин томилгоо хаах</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Хаах огноо <span className="text-danger-emphasis">*</span></Label>
                <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
                {errors.endDate && <p className="text-xs text-danger-emphasis">{errors.endDate}</p>}
              </div>
              <div className="space-y-1.5">
                <Label>Тушаалын дугаар</Label>
                <Input value={endOrderNo} onChange={e => setEndOrderNo(e.target.value)} placeholder="№" />
              </div>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Шинэ томилгоо</p>
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Шинэ нэгж</Label>
                  <Select value={newOrgUnitId || "__none__"} onValueChange={v => {
                    setNewOrgUnitId(v === "__none__" ? "" : v);
                    setNewPositionId("");
                  }}>
                    <SelectTrigger><SelectValue placeholder="Нэгж сонгох" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                      {orgUnits.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Шинэ албан тушаал</Label>
                  <Select value={newPositionId || "__none__"} onValueChange={v => setNewPositionId(v === "__none__" ? "" : v)}>
                    <SelectTrigger><SelectValue placeholder="Сонгох" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                      {filteredPositions.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Томилгооны огноо <span className="text-danger-emphasis">*</span></Label>
                  <Input type="date" value={newAppointedDate} onChange={e => setNewAppointedDate(e.target.value)} />
                  {errors.newAppointedDate && <p className="text-xs text-danger-emphasis">{errors.newAppointedDate}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label>Тушаалын дугаар</Label>
                  <Input value={newOrderNo} onChange={e => setNewOrderNo(e.target.value)} placeholder="№" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Томилгооны хэлбэр</Label>
                <Select value={newSubtype || "__none__"} onValueChange={v => setNewSubtype(v === "__none__" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Хэлбэр" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                    {APPOINTMENT_SUBTYPES.map(s => <SelectItem key={s} value={s}>{APPOINTMENT_SUBTYPE_LABELS[s]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isPending}>Болих</Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Шилжүүлэх
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────
// Change Position Dialog
// ─────────────────────────────────────────────────────────────

function ChangePositionDialog({
  open, onClose, profileId, appointment, positionList,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  appointment: AppointmentWithNames;
  positionList: PositionSimple[];
}) {
  const router = useRouter();
  const [isPending, startTransitionFn] = useTransition();
  const [appointedDate, setAppointedDate] = useState("");
  const [endOrderNo, setEndOrderNo] = useState("");
  const [newPositionId, setNewPositionId] = useState("");
  const [newOrderNo, setNewOrderNo] = useState("");
  const [newSubtype, setNewSubtype] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const unitPositions = positionList.filter(p =>
    !p.orgUnitId || p.orgUnitId === appointment.orgUnitId,
  );

  function handleClose() {
    setAppointedDate(""); setEndOrderNo(""); setNewPositionId("");
    setNewOrderNo(""); setNewSubtype(""); setErrors({});
    onClose();
  }

  function handleSubmit() {
    startTransitionFn(async () => {
      const result = await changePositionAppointment(profileId, {
        appointmentId: appointment.id,
        appointedDate, endOrderNo, newPositionId, newOrderNo, newSubtype,
      });
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success("Албан тушаал өөрчлөгдлөө. Ажлын түүхэд бичигдлээ.");
      router.refresh();
      handleClose();
    });
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Албан тушаал өөрчлөх</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <p className="font-medium text-foreground">{appointment.positionName ?? "Томилгоо"}</p>
            {appointment.unitName && <p className="mt-0.5 text-muted-foreground">{appointment.unitName}</p>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Хүчин төгөлдөр огноо <span className="text-danger-emphasis">*</span></Label>
              <Input type="date" value={appointedDate} onChange={e => setAppointedDate(e.target.value)} />
              {errors.appointedDate && <p className="text-xs text-danger-emphasis">{errors.appointedDate}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Хаах тушаал №</Label>
              <Input value={endOrderNo} onChange={e => setEndOrderNo(e.target.value)} placeholder="№" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Шинэ албан тушаал</Label>
            <Select value={newPositionId || "__none__"} onValueChange={v => setNewPositionId(v === "__none__" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="Тушаал сонгох" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                {unitPositions.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Шинэ тушаалын дугаар</Label>
              <Input value={newOrderNo} onChange={e => setNewOrderNo(e.target.value)} placeholder="№" />
            </div>
            <div className="space-y-1.5">
              <Label>Томилгооны хэлбэр</Label>
              <Select value={newSubtype || "__none__"} onValueChange={v => setNewSubtype(v === "__none__" ? "" : v)}>
                <SelectTrigger><SelectValue placeholder="Хэлбэр" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                  {APPOINTMENT_SUBTYPES.map(s => <SelectItem key={s} value={s}>{APPOINTMENT_SUBTYPE_LABELS[s]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isPending}>Болих</Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Өөрчлөх
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────
// Grouped Action Chooser Dialog
// ─────────────────────────────────────────────────────────────

function ActionChooserDialog({
  open, onClose, profileStatus,
  onTerminate, onLeave, onTransfer, onChangePosition, onReturn,
}: {
  open: boolean;
  onClose: () => void;
  profileStatus: string;
  onTerminate: (t: TerminationType) => void;
  onLeave: (l: LeaveType) => void;
  onTransfer: () => void;
  onChangePosition: () => void;
  onReturn: () => void;
}) {
  const isOnLeave = profileStatus === "on_leave";

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Томилгооны өөрчлөлт</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-1">

          {/* ГАРАХ */}
          {!isOnLeave && (
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-danger-emphasis">
                <LogOut className="h-3 w-3" />
                Гарах
              </p>
              {TERMINATION_TYPES.map(t => (
                <button
                  key={t}
                  onClick={() => onTerminate(t)}
                  className="w-full rounded-lg border border-border p-2.5 text-left transition-colors hover:bg-muted/50"
                >
                  <p className="text-sm font-medium text-foreground">{TERMINATION_TYPE_LABELS[t]}</p>
                </button>
              ))}
            </div>
          )}

          {/* ТҮР ЧӨЛӨӨ */}
          {!isOnLeave && (
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-warning">
                <Timer className="h-3 w-3" />
                Түр чөлөө
              </p>
              {LEAVE_TYPES.map(l => (
                <button
                  key={l}
                  onClick={() => onLeave(l)}
                  className="w-full rounded-lg border border-border p-2.5 text-left transition-colors hover:bg-muted/50"
                >
                  <p className="text-sm font-medium text-foreground">{LEAVE_TYPE_LABELS[l]}</p>
                </button>
              ))}
            </div>
          )}

          {/* БҮТЭЦ */}
          {!isOnLeave && (
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Бүтэц</p>
              <button
                onClick={onTransfer}
                className="w-full rounded-lg border border-border p-2.5 text-left transition-colors hover:bg-muted/50"
              >
                <p className="text-sm font-medium text-foreground">Шилжүүлэх</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Өөр нэгж / хэлтэст шилжүүлэх</p>
              </button>
              <button
                onClick={onChangePosition}
                className="w-full rounded-lg border border-border p-2.5 text-left transition-colors hover:bg-muted/50"
              >
                <p className="text-sm font-medium text-foreground">Албан тушаал өөрчлөх</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Мөн нэгжид шинэ тушаалд томилох</p>
              </button>
            </div>
          )}

          {/* ЭРГЭН ОРОХ — зөвхөн on_leave үед */}
          {isOnLeave && (
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-success">
                <RefreshCw className="h-3 w-3" />
                Эргэн орох
              </p>
              <button
                onClick={onReturn}
                className="w-full rounded-lg border border-success/30 bg-success-subtle p-2.5 text-left transition-colors hover:bg-success/20"
              >
                <p className="text-sm font-medium text-foreground">Чөлөөнөөс эргэн орох</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Чөлөөг дуусгавар болгож, идэвхтэй болгоно</p>
              </button>
            </div>
          )}

        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────
// Main EmploymentTab
// ─────────────────────────────────────────────────────────────

export function EmploymentTab({
  profileId, profileStatus, canWrite, history, appointments, activeLeave, activeSubstitutes, orgUnits, positionList, orgName,
}: Props) {
  const router = useRouter();
  const [isPending, startTransitionFn] = useTransition();

  // History state
  const [histOpen, setHistOpen]         = useState(false);
  const [editHist, setEditHist]         = useState<EmploymentHistory | null>(null);
  const [deleteHistId, setDeleteHistId] = useState<string | null>(null);

  // Appointment state
  const [aptOpen, setAptOpen]           = useState(false);
  const [editApt, setEditApt]           = useState<AppointmentWithNames | null>(null);
  const [deleteAptId, setDeleteAptId]   = useState<string | null>(null);

  // Action flow state
  const [actionApt, setActionApt]       = useState<AppointmentWithNames | null>(null);
  const [actionType, setActionType]     = useState<ActionType>(null);
  const [terminationType, setTermType]  = useState<TerminationType | null>(null);
  const [leaveType, setLeaveType]       = useState<LeaveType | null>(null);

  const isChooserOpen = actionApt !== null && actionType === null;

  function openChooser(apt: AppointmentWithNames) {
    setActionApt(apt);
    setActionType(null);
    setTermType(null);
    setLeaveType(null);
  }

  function closeAll() {
    setActionApt(null);
    setActionType(null);
    setTermType(null);
    setLeaveType(null);
  }

  function handleDeleteHist() {
    if (!deleteHistId) return;
    startTransitionFn(async () => {
      const result = await deleteEmploymentHistory(deleteHistId, profileId);
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Устгагдлаа.");
      router.refresh();
      setDeleteHistId(null);
    });
  }

  function handleDeleteApt() {
    if (!deleteAptId) return;
    startTransitionFn(async () => {
      const result = await deleteAppointment(deleteAptId, profileId);
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Устгагдлаа.");
      router.refresh();
      setDeleteAptId(null);
    });
  }

  const sortedHistory = [...history].sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    return (b.startDate ?? "").localeCompare(a.startDate ?? "");
  });

  const sortedApts = [...appointments].sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    return (b.appointedDate ?? "").localeCompare(a.appointedDate ?? "");
  });

  return (
    <div className="space-y-6">
      {/* Duration card */}
      {(history.length > 0 || appointments.length > 0) && (
        <DurationCard
          history={history}
          appointments={appointments.map(a => ({
            appointedDate:      a.appointedDate,
            endDate:            a.endDate,
            isCurrent:          a.isCurrent,
            appointmentSubtype: a.appointmentSubtype,
          }))}
        />
      )}

      {/* Active leave banner */}
      {activeLeave && (
        <div className="flex items-center gap-3 rounded-lg border border-warning/30 bg-warning-subtle px-4 py-3">
          <Timer className="h-4 w-4 text-warning flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-warning-emphasis">
              {LEAVE_TYPE_LABELS[activeLeave.leaveType as LeaveType] ?? activeLeave.leaveType}
            </p>
            <p className="text-xs text-warning">
              {activeLeave.startDate} {activeLeave.expectedEndDate ? `→ ${activeLeave.expectedEndDate} (төлөвлөсөн)` : ""}
            </p>
          </div>
        </div>
      )}

      {/* Employment History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">Ажлын түүх</h3>
            {history.length > 0 && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                {history.length}
              </span>
            )}
          </div>
          {canWrite && (
            <Button size="sm" variant="outline" onClick={() => { setEditHist(null); setHistOpen(true); }}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Нэмэх
            </Button>
          )}
        </div>

        {sortedHistory.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
            Ажлын түүх бүртгэгдээгүй байна.
          </div>
        ) : (
          <div className="space-y-2">
            {sortedHistory.map(row => (
              <HistoryItem
                key={row.id}
                row={row}
                canWrite={canWrite}
                onEdit={() => { setEditHist(row); setHistOpen(true); }}
                onDelete={() => setDeleteHistId(row.id)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Appointments */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">Томилгоо</h3>
            {appointments.length > 0 && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                {appointments.length}
              </span>
            )}
          </div>
          {canWrite && (
            <Button size="sm" variant="outline" onClick={() => { setEditApt(null); setAptOpen(true); }}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Нэмэх
            </Button>
          )}
        </div>

        {profileStatus === "archive" && canWrite && (
          <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Архивласан ажилтан. Дахин ажилд авахдаа одоогийн үндсэн томилгоо нэмнэ үү — бүртгэл идэвхтэй болно.
            Системд нэвтрэх эрхийг хэрэглэгчийн хэсгээс тусад нь сэргээнэ.
          </p>
        )}

        {sortedApts.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
            Томилгоо, цол зэрэгний мэдээлэл бүртгэгдээгүй байна.
          </div>
        ) : (
          <div className="space-y-2">
            {sortedApts.map(row => (
              <AppointmentItem
                key={row.id}
                row={row}
                canWrite={canWrite}
                profileStatus={profileStatus}
                onEdit={() => { setEditApt(row); setAptOpen(true); }}
                onDelete={() => setDeleteAptId(row.id)}
                onAction={row.isCurrent ? () => openChooser(row) : undefined}
              />
            ))}
          </div>
        )}
      </section>

      {/* Dialogs */}
      <HistoryDialog
        key={editHist?.id ?? "new-hist"}
        open={histOpen}
        onClose={() => { setHistOpen(false); setEditHist(null); }}
        profileId={profileId}
        orgName={orgName}
        orgUnits={orgUnits}
        positionList={positionList}
        initial={editHist}
      />
      <AppointmentDialog
        key={editApt?.id ?? "new-apt"}
        open={aptOpen}
        onClose={() => { setAptOpen(false); setEditApt(null); }}
        profileId={profileId}
        initial={editApt}
        orgUnits={orgUnits}
        positionList={positionList}
        hasOtherPrimary={appointments.some((a) => a.isCurrent && a.id !== editApt?.id && isPrimarySubtype(a.appointmentSubtype))}
      />

      {/* Delete confirms */}
      <ConfirmDialog
        open={!!deleteHistId}
        onOpenChange={v => { if (!v) setDeleteHistId(null); }}
        title="Ажлын түүх устгах уу?"
        description="Энэ үйлдлийг буцааж болохгүй."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={handleDeleteHist}
      />
      <ConfirmDialog
        open={!!deleteAptId}
        onOpenChange={v => { if (!v) setDeleteAptId(null); }}
        title="Томилгоо / цол устгах уу?"
        description="Энэ үйлдлийг буцааж болохгүй."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={handleDeleteApt}
      />

      {/* Grouped action chooser */}
      <ActionChooserDialog
        open={isChooserOpen}
        onClose={closeAll}
        profileStatus={profileStatus}
        onTerminate={t => { setTermType(t); setActionType("terminate"); }}
        onLeave={l => { setLeaveType(l); setActionType("leave"); }}
        onTransfer={() => setActionType("transfer")}
        onChangePosition={() => setActionType("changePosition")}
        onReturn={() => setActionType("returnFromLeave")}
      />

      {/* Terminate */}
      {actionApt && actionType === "terminate" && terminationType && (
        <TerminateDialog
          open
          onClose={closeAll}
          profileId={profileId}
          appointment={actionApt}
          terminationType={terminationType}
        />
      )}

      {/* Start Leave */}
      {actionApt && actionType === "leave" && leaveType && (
        <StartLeaveDialog
          open
          onClose={closeAll}
          profileId={profileId}
          appointment={actionApt}
          leaveType={leaveType}
        />
      )}

      {/* Transfer */}
      {actionApt && actionType === "transfer" && (
        <TransferDialog
          open
          onClose={closeAll}
          profileId={profileId}
          appointment={actionApt}
          orgUnits={orgUnits}
          positionList={positionList}
        />
      )}

      {/* Change Position */}
      {actionApt && actionType === "changePosition" && (
        <ChangePositionDialog
          open
          onClose={closeAll}
          profileId={profileId}
          appointment={actionApt}
          positionList={positionList}
        />
      )}

      {/* Return from Leave */}
      {actionType === "returnFromLeave" && activeLeave && (
        <ReturnFromLeaveDialog
          open
          onClose={closeAll}
          profileId={profileId}
          activeLeave={activeLeave}
          activeSubstitutes={activeSubstitutes}
        />
      )}
    </div>
  );
}
