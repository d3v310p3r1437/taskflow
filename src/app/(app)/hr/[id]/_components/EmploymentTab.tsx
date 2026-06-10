"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Plus, Pencil, Trash2, Briefcase, Award, Clock, Building2, Loader2,
  CheckCircle2, ChevronRight,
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
import { ConfirmDialog, FileAttachment } from "@/components/shared";
import {
  upsertEmploymentHistory, deleteEmploymentHistory,
  upsertAppointment, deleteAppointment,
  dismissAppointment, transferAppointment, changePositionAppointment,
} from "@/server/actions/employee-employment";
import type { AppointmentWithNames } from "@/server/actions/employee-employment";
import {
  POSITION_CATEGORIES, POSITION_CATEGORY_LABELS, POSITION_CATEGORY_SHORT,
  POSITION_TYPES, POSITION_TYPE_LABELS,
  APPOINTMENT_TYPES, APPOINTMENT_TYPE_LABELS,
  APPOINTMENT_SUBTYPES, APPOINTMENT_SUBTYPE_LABELS,
  GOVERNMENT_CATEGORIES,
} from "@/db/schema/employee-employment";
import { calcServiceDuration, type AppointmentRow } from "@/lib/utils/service-duration";
import type { EmploymentHistory } from "@/db/schema";

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

type OrgUnitSimple  = { id: string; name: string };
type PositionSimple = { id: string; name: string; orgUnitId: string | null };

interface Props {
  profileId:   string;
  canWrite:    boolean;
  history:     EmploymentHistory[];
  appointments: AppointmentWithNames[];
  orgUnits:    OrgUnitSimple[];
  positionList: PositionSimple[];
}

// ─────────────────────────────────────────────────────────────
// Category / Type badge helpers
// ─────────────────────────────────────────────────────────────

const CAT_COLORS: Record<string, string> = {
  tut: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
  tz:  "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  tt:  "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  tu:  "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
};
const APT_COLORS: Record<string, string> = {
  tomilgoo:   "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  tsol_olgoh: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  zereg_dev:  "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
  shiljuuleg: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

function Badge({ label, colorClass }: { label: string; colorClass: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${colorClass}`}>
      {label}
    </span>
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
  open, onClose, profileId, initial,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  initial?: EmploymentHistory | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fields, setFields] = useState<HistFields>(() =>
    initial
      ? {
          id: initial.id,
          organizationName: initial.organizationName,
          unitName: initial.unitName ?? "",
          positionName: initial.positionName,
          positionCategory: initial.positionCategory ?? "",
          positionType: initial.positionType ?? "",
          startDate: initial.startDate ?? "",
          startOrderNo: initial.startOrderNo ?? "",
          endDate: initial.endDate ?? "",
          endOrderNo: initial.endOrderNo ?? "",
          reason: initial.reason ?? "",
          isInternal: initial.isInternal,
          orderFileUrl: initial.orderFileUrl ?? "",
        }
      : emptyHist(),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  function set(k: keyof HistFields, v: string | boolean) {
    setFields(f => ({ ...f, [k]: v }));
    setErrors(e => { const n = { ...e }; delete n[k]; return n; });
  }

  function handleClose() {
    setFields(initial ? {
      id: initial.id,
      organizationName: initial.organizationName,
      unitName: initial.unitName ?? "",
      positionName: initial.positionName,
      positionCategory: initial.positionCategory ?? "",
      positionType: initial.positionType ?? "",
      startDate: initial.startDate ?? "",
      startOrderNo: initial.startOrderNo ?? "",
      endDate: initial.endDate ?? "",
      endOrderNo: initial.endOrderNo ?? "",
      reason: initial.reason ?? "",
      isInternal: initial.isInternal,
      orderFileUrl: initial.orderFileUrl ?? "",
    } : emptyHist());
    setErrors({});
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
          {/* Байгуулага */}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label>Байгуулагын нэр <span className="text-destructive">*</span></Label>
              <Input
                value={fields.organizationName}
                onChange={e => set("organizationName", e.target.value)}
                placeholder="Байгуулагын нэр"
              />
              {errors.organizationName && <p className="text-xs text-destructive">{errors.organizationName}</p>}
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>Нэгжийн нэр</Label>
              <Input
                value={fields.unitName}
                onChange={e => set("unitName", e.target.value)}
                placeholder="Нэгж, хэлтэс"
              />
            </div>
          </div>

          {/* Албан тушаал */}
          <div className="space-y-1.5">
            <Label>Албан тушаалын нэр <span className="text-destructive">*</span></Label>
            <Input
              value={fields.positionName}
              onChange={e => set("positionName", e.target.value)}
              placeholder="Албан тушаалын нэр"
            />
            {errors.positionName && <p className="text-xs text-destructive">{errors.positionName}</p>}
          </div>

          {/* Ангилал + Төрөл */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Ангилал</Label>
              {fields.isInternal ? (
                <div className="flex items-center gap-2">
                  <Select value={fields.positionCategory || "__none__"} disabled>
                    <SelectTrigger className="opacity-60"><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— Ангилалгүй —</SelectItem>
                      {POSITION_CATEGORIES.map(c => (
                        <SelectItem key={c} value={c}>{POSITION_CATEGORY_LABELS[c]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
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
              {fields.isInternal && (
                <p className="text-xs text-muted-foreground">Байгуулагаас автомат</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Төрөл</Label>
              {fields.isInternal ? (
                <Select value={fields.positionType || "__none__"} disabled>
                  <SelectTrigger className="opacity-60"><SelectValue placeholder="—" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                    {POSITION_TYPES.map(t => (
                      <SelectItem key={t} value={t}>{POSITION_TYPE_LABELS[t]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
              {fields.isInternal && (
                <p className="text-xs text-muted-foreground">Тушаалаас автомат</p>
              )}
            </div>
          </div>

          {/* Огноо + Тушаал */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Эхлэх огноо <span className="text-destructive">*</span></Label>
              <Input
                type="date"
                value={fields.startDate}
                onChange={e => set("startDate", e.target.value)}
              />
              {errors.startDate && <p className="text-xs text-destructive">{errors.startDate}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Эхлэх тушаал №</Label>
              <Input
                value={fields.startOrderNo}
                onChange={e => set("startOrderNo", e.target.value)}
                placeholder="Тушаалын дугаар"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Дуусах огноо</Label>
              <Input
                type="date"
                value={fields.endDate}
                onChange={e => set("endDate", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Дуусгавар тушаал №</Label>
              <Input
                value={fields.endOrderNo}
                onChange={e => set("endOrderNo", e.target.value)}
                placeholder="Тушаалын дугаар"
              />
            </div>
          </div>

          {/* Үндэслэл */}
          <div className="space-y-1.5">
            <Label>Үндэслэл / шалтгаан</Label>
            <Textarea
              value={fields.reason}
              onChange={e => set("reason", e.target.value)}
              placeholder="Гарсан шалтгаан, үндэслэл..."
              rows={2}
            />
          </div>

          {/* Тушаалын файл */}
          <div className="space-y-1.5">
            <Label>Тушаалын файл</Label>
            <FileAttachment
              value={fields.orderFileUrl || null}
              onChange={url => set("orderFileUrl", url ?? "")}
              folder="hr-docs"
              label="Тушаал хавсаргах"
            />
          </div>

          {/* Checkboxes */}
          <div className="flex items-center gap-2">
            <Checkbox
              id="isInternal"
              checked={fields.isInternal}
              onCheckedChange={v => set("isInternal", !!v)}
            />
            <Label htmlFor="isInternal" className="font-normal cursor-pointer">
              Энэ байгуулагад ажилласан (хугацаа тооцоонд оруулах)
            </Label>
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

type AptFields = {
  id?: string;
  appointmentSubtype: string;
  orgUnitId: string;
  positionId: string;
  rankOrTitle: string;
  appointedDate: string;
  orderNo: string;
  orderFileUrl: string;
  endDate: string;
};

const emptyApt = (): AptFields => ({
  appointmentSubtype: "",
  orgUnitId: "", positionId: "",
  rankOrTitle: "", appointedDate: "", orderNo: "",
  orderFileUrl: "", endDate: "",
});

function AppointmentDialog({
  open, onClose, profileId, initial, orgUnits, positionList,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  initial?: AppointmentWithNames | null;
  orgUnits: OrgUnitSimple[];
  positionList: PositionSimple[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fields, setFields] = useState<AptFields>(() =>
    initial
      ? {
          id: initial.id,
          appointmentSubtype: initial.appointmentSubtype ?? "",
          orgUnitId: initial.orgUnitId ?? "",
          positionId: initial.positionId ?? "",
          rankOrTitle: initial.rankOrTitle ?? "",
          appointedDate: initial.appointedDate ?? "",
          orderNo: initial.orderNo ?? "",
          orderFileUrl: initial.orderFileUrl ?? "",
          endDate: initial.endDate ?? "",
        }
      : emptyApt(),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  function set(k: keyof AptFields, v: string | boolean) {
    setFields(f => ({ ...f, [k]: v }));
    setErrors(e => { const n = { ...e }; delete n[k]; return n; });
  }

  function handleClose() {
    setFields(initial ? {
      id: initial.id,
      appointmentSubtype: initial.appointmentSubtype ?? "",
      orgUnitId: initial.orgUnitId ?? "",
      positionId: initial.positionId ?? "",
      rankOrTitle: initial.rankOrTitle ?? "",
      appointedDate: initial.appointedDate ?? "",
      orderFileUrl: initial.orderFileUrl ?? "",
      orderNo: initial.orderNo ?? "",
      endDate: initial.endDate ?? "",
    } : emptyApt());
    setErrors({});
    onClose();
  }

  function handleSubmit() {
    startTransition(async () => {
      const result = await upsertAppointment(profileId, {
        ...fields,
        appointmentType: "tomilgoo",
        isCurrent: true,
        orgUnitId: fields.orgUnitId || undefined,
        positionId: fields.positionId || undefined,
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

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? "Томилгоо засах" : "Томилгоо нэмэх"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Томилгооны хэлбэр */}
          <div className="space-y-1.5">
            <Label>Томилгооны хэлбэр</Label>
            <Select value={fields.appointmentSubtype || "__none__"} onValueChange={v => set("appointmentSubtype", v === "__none__" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="Хэлбэр сонгох" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                {APPOINTMENT_SUBTYPES.map(s => (
                  <SelectItem key={s} value={s}>{APPOINTMENT_SUBTYPE_LABELS[s]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Нэгж + Албан тушаал */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Нэгж</Label>
              <Select
                value={fields.orgUnitId || undefined}
                onValueChange={v => {
                  set("orgUnitId", v);
                  // Нэгж өөрчлөгдөхөд тухайн нэгжид хамаарахгүй тушаалыг цэвэрлэнэ
                  if (fields.positionId) {
                    const pos = positionList.find(p => p.id === fields.positionId);
                    if (pos && pos.orgUnitId && pos.orgUnitId !== v) {
                      set("positionId", "");
                    }
                  }
                }}
              >
                <SelectTrigger><SelectValue placeholder="Нэгж сонгох" /></SelectTrigger>
                <SelectContent>
                  {orgUnits.map(u => (
                    <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Албан тушаал</Label>
              {(() => {
                const filtered = fields.orgUnitId
                  ? positionList.filter(p => !p.orgUnitId || p.orgUnitId === fields.orgUnitId)
                  : positionList;
                return (
                  <Select value={fields.positionId || "__none__"} onValueChange={v => set("positionId", v === "__none__" ? "" : v)}>
                    <SelectTrigger><SelectValue placeholder="Сонгох" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— Тодорхойгүй —</SelectItem>
                      {filtered.map(p => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                );
              })()}
            </div>
          </div>

          {/* Зэрэг / цол */}
          <div className="space-y-1.5">
            <Label>Зэрэг дэв / цол</Label>
            <Input
              value={fields.rankOrTitle}
              onChange={e => set("rankOrTitle", e.target.value)}
              placeholder="Жишээ: II зэрэг, Дэслэгч..."
            />
          </div>

          {/* Огноо + Тушаал */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Тушаалын огноо <span className="text-destructive">*</span></Label>
              <Input
                type="date"
                value={fields.appointedDate}
                onChange={e => set("appointedDate", e.target.value)}
              />
              {errors.appointedDate && <p className="text-xs text-destructive">{errors.appointedDate}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Тушаалын дугаар</Label>
              <Input
                value={fields.orderNo}
                onChange={e => set("orderNo", e.target.value)}
                placeholder="№"
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>
                Дуусах огноо
                <span className="ml-1.5 text-xs text-muted-foreground">(хоосон үлдвэл хугацаагүй)</span>
              </Label>
              <Input
                type="date"
                value={fields.endDate}
                onChange={e => set("endDate", e.target.value)}
              />
            </div>
          </div>

          {/* Тушаалын файл */}
          <div className="space-y-1.5">
            <Label>Тушаалын файл</Label>
            <FileAttachment
              value={fields.orderFileUrl || null}
              onChange={url => set("orderFileUrl", url ?? "")}
              folder="hr-docs"
              label="Тушаал хавсаргах"
            />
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
// Duration card
// ─────────────────────────────────────────────────────────────

function DurationCard({
  history,
  appointments,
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
      row.isCurrent
        ? "border-primary/40 bg-primary/5"
        : "border-border bg-card"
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
            <Badge
              label={POSITION_CATEGORY_SHORT[row.positionCategory as keyof typeof POSITION_CATEGORY_SHORT] ?? row.positionCategory}
              colorClass={CAT_COLORS[row.positionCategory] ?? "bg-muted text-muted-foreground"}
            />
          )}
          {row.positionType && (
            <Badge
              label={POSITION_TYPE_LABELS[row.positionType as keyof typeof POSITION_TYPE_LABELS] ?? row.positionType}
              colorClass="bg-muted text-muted-foreground"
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
          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={onDelete}>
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
  row, canWrite, onEdit, onDelete, onAction,
}: {
  row: AppointmentWithNames;
  canWrite: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onAction?: () => void;
}) {
  const unitName = row.unitName ?? null;
  const posName  = row.positionName ?? null;

  return (
    <div className={`relative rounded-lg border p-4 transition-colors ${
      row.isCurrent
        ? "border-primary/40 bg-primary/5"
        : "border-border bg-card"
    }`}>
      {row.isCurrent && (
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
          <CheckCircle2 className="h-3 w-3" />
          Одоогийн
        </span>
      )}
      <div className="pr-20">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            label={APPOINTMENT_TYPE_LABELS[row.appointmentType as keyof typeof APPOINTMENT_TYPE_LABELS] ?? row.appointmentType}
            colorClass={APT_COLORS[row.appointmentType] ?? "bg-muted text-muted-foreground"}
          />
          {row.appointmentSubtype && (
            <Badge
              label={APPOINTMENT_SUBTYPE_LABELS[row.appointmentSubtype as keyof typeof APPOINTMENT_SUBTYPE_LABELS] ?? row.appointmentSubtype}
              colorClass="bg-muted text-muted-foreground"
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
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={onDelete}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Dismiss Dialog
// ─────────────────────────────────────────────────────────────

function DismissDialog({
  open, onClose, profileId, appointment,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  appointment: AppointmentWithNames;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [endDate, setEndDate] = useState("");
  const [endOrderNo, setEndOrderNo] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleClose() {
    setEndDate(""); setEndOrderNo(""); setReason(""); setErrors({});
    onClose();
  }

  function handleSubmit() {
    startTransition(async () => {
      const result = await dismissAppointment(profileId, {
        appointmentId: appointment.id,
        endDate, endOrderNo, reason,
      });
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success("Ажилтан чөлөөлөгдлөө. Ажлын түүхэд бичигдлээ.");
      router.refresh();
      handleClose();
    });
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Ажилтан чөлөөлөх</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <p className="font-medium text-foreground">{appointment.positionName ?? "Томилгоо"}</p>
            {appointment.unitName && <p className="mt-0.5 text-muted-foreground">{appointment.unitName}</p>}
            <p className="mt-0.5 text-xs text-muted-foreground">
              {appointment.appointedDate ?? "—"} <ChevronRight className="inline h-3 w-3" /> Одоо
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Чөлөөлөх огноо <span className="text-destructive">*</span></Label>
              <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
              {errors.endDate && <p className="text-xs text-destructive">{errors.endDate}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Тушаалын дугаар</Label>
              <Input value={endOrderNo} onChange={e => setEndOrderNo(e.target.value)} placeholder="№" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Шалтгаан</Label>
            <Textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} placeholder="Гарсан шалтгаан..." />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isPending}>Болих</Button>
          <Button variant="destructive" onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Чөлөөлөх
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
  const [isPending, startTransition] = useTransition();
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
    startTransition(async () => {
      const result = await transferAppointment(profileId, {
        appointmentId: appointment.id,
        endDate, endOrderNo,
        newOrgUnitId, newPositionId,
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
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Хаах огноо <span className="text-destructive">*</span></Label>
                <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
                {errors.endDate && <p className="text-xs text-destructive">{errors.endDate}</p>}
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
              <div className="grid grid-cols-2 gap-3">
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
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Томилгооны огноо <span className="text-destructive">*</span></Label>
                  <Input type="date" value={newAppointedDate} onChange={e => setNewAppointedDate(e.target.value)} />
                  {errors.newAppointedDate && <p className="text-xs text-destructive">{errors.newAppointedDate}</p>}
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
  const [isPending, startTransition] = useTransition();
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
    startTransition(async () => {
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
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Хүчин төгөлдөр огноо <span className="text-destructive">*</span></Label>
              <Input type="date" value={appointedDate} onChange={e => setAppointedDate(e.target.value)} />
              {errors.appointedDate && <p className="text-xs text-destructive">{errors.appointedDate}</p>}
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
          <div className="grid grid-cols-2 gap-3">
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
// Main EmploymentTab
// ─────────────────────────────────────────────────────────────

export function EmploymentTab({
  profileId, canWrite, history, appointments, orgUnits, positionList,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // History state
  const [histOpen, setHistOpen]     = useState(false);
  const [editHist, setEditHist]     = useState<EmploymentHistory | null>(null);
  const [deleteHistId, setDeleteHistId] = useState<string | null>(null);

  // Appointment state
  const [aptOpen, setAptOpen]       = useState(false);
  const [editApt, setEditApt]       = useState<AppointmentWithNames | null>(null);
  const [deleteAptId, setDeleteAptId] = useState<string | null>(null);

  // Appointment action flow
  const [actionApt, setActionApt]   = useState<AppointmentWithNames | null>(null);
  const [actionType, setActionType] = useState<"dismiss" | "transfer" | "changePosition" | null>(null);

  function openAction(apt: AppointmentWithNames) {
    setActionApt(apt);
    setActionType(null);
  }
  function closeAction() {
    setActionApt(null);
    setActionType(null);
  }

  function handleDeleteHist() {
    if (!deleteHistId) return;
    startTransition(async () => {
      const result = await deleteEmploymentHistory(deleteHistId, profileId);
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Устгагдлаа.");
      router.refresh();
      setDeleteHistId(null);
    });
  }

  function handleDeleteApt() {
    if (!deleteAptId) return;
    startTransition(async () => {
      const result = await deleteAppointment(deleteAptId, profileId);
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Устгагдлаа.");
      router.refresh();
      setDeleteAptId(null);
    });
  }

  // Sort: current first, then descending by startDate/appointedDate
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
            <Button
              size="sm"
              variant="outline"
              onClick={() => { setEditHist(null); setHistOpen(true); }}
            >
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
            <Button
              size="sm"
              variant="outline"
              onClick={() => { setEditApt(null); setAptOpen(true); }}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Нэмэх
            </Button>
          )}
        </div>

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
                onEdit={() => { setEditApt(row); setAptOpen(true); }}
                onDelete={() => setDeleteAptId(row.id)}
                onAction={row.isCurrent ? () => openAction(row) : undefined}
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

      {/* Action chooser dialog */}
      <Dialog open={actionApt !== null && actionType === null} onOpenChange={v => { if (!v) closeAction(); }}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle>Томилгооны өөрчлөлт</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <button
              onClick={() => setActionType("dismiss")}
              className="w-full rounded-lg border border-border p-3 text-left transition-colors hover:bg-muted/50"
            >
              <p className="text-sm font-medium text-foreground">Чөлөөлөх</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Ажлаас гарсан / чөлөөлөгдсөн</p>
            </button>
            <button
              onClick={() => setActionType("transfer")}
              className="w-full rounded-lg border border-border p-3 text-left transition-colors hover:bg-muted/50"
            >
              <p className="text-sm font-medium text-foreground">Шилжүүлэх</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Өөр нэгж / хэлтэст шилжүүлэх</p>
            </button>
            <button
              onClick={() => setActionType("changePosition")}
              className="w-full rounded-lg border border-border p-3 text-left transition-colors hover:bg-muted/50"
            >
              <p className="text-sm font-medium text-foreground">Албан тушаал өөрчлөх</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Мөн нэгжид шинэ тушаалд томилох</p>
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Action dialogs */}
      {actionApt && actionType === "dismiss" && (
        <DismissDialog
          open
          onClose={closeAction}
          profileId={profileId}
          appointment={actionApt}
        />
      )}
      {actionApt && actionType === "transfer" && (
        <TransferDialog
          open
          onClose={closeAction}
          profileId={profileId}
          appointment={actionApt}
          orgUnits={orgUnits}
          positionList={positionList}
        />
      )}
      {actionApt && actionType === "changePosition" && (
        <ChangePositionDialog
          open
          onClose={closeAction}
          profileId={profileId}
          appointment={actionApt}
          positionList={positionList}
        />
      )}
    </div>
  );
}
