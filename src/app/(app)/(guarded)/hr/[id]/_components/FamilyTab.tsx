"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, Users, Baby, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog, StatusBadge } from "@/components/shared";
import { upsertFamily, deleteFamily, upsertChild, deleteChild } from "@/server/actions/employee-extra";
import { requestEntityChange } from "@/server/actions/employee-change-requests";
import type { PendingRequestRef } from "@/server/actions/employee-change-requests";
import {
  FAMILY_RELATION_LABELS,
  FAMILY_RELATIONS_BY_CATEGORY,
} from "@/db/schema/employee-extra";
import type { EmployeeFamily, EmployeeChild } from "@/db/schema";
import { parseRegisterNo, toDateInputValue, fmtAgeYMD } from "@/lib/utils/parse-register";

interface Props {
  profileId:          string;
  canWrite:           boolean;
  items:              EmployeeFamily[];
  children:           EmployeeChild[];
  employeeGender?:    string | null;
  employeeFirstName?: string | null;
  isOwnProfile?:      boolean;
  pendingRequests?:   PendingRequestRef[];
}

type FamilyForm = {
  id?:          string;
  category:     string;
  relationType: string;
  name:         string;
  birthYear:    string;
  birthPlace:   string;
  occupation:   string;
};

type ChildForm = {
  id?:            string;
  isForeign:      boolean;
  lastName:       string;
  firstName:      string;
  registrationNo: string;
  foreignDocumentNumber: string;
  // manual (гадаад иргэн)
  birthDate: string;
  gender:    "male" | "female" | "";
  // derived preview (Монгол — register-ээс)
  parsedBirthDate: string | null;
  parsedGender:    "male" | "female" | null;
};

// ── Pending badge ─────────────────────────────────────────────

function PendingBadge() {
  return <StatusBadge variant="warning" label="Хүлээгдэж буй" />;
}

// ── Small relation badge ───────────────────────────────────────

function RelBadge({ type }: { type: string }) {
  const label = FAMILY_RELATION_LABELS[type as keyof typeof FAMILY_RELATION_LABELS] ?? type;
  return <StatusBadge variant="neutral" label={label} />;
}

// ── Gender badge ──────────────────────────────────────────────

function GenderBadge({ gender }: { gender: string | null | undefined }) {
  if (!gender) return null;
  return (
    <StatusBadge
      variant={gender === "male" ? "blue" : "pink"}
      label={gender === "male" ? "Эрэгтэй" : "Эмэгтэй"}
    />
  );
}

// ── Family section ────────────────────────────────────────────

function FamilySection({
  title, icon, items, showEdit, isOwnProfile, pendingRequests, onAdd, onEdit, onDelete,
}: {
  title:           string;
  icon:            React.ReactNode;
  items:           EmployeeFamily[];
  showEdit:        boolean;
  isOwnProfile?:   boolean;
  pendingRequests: PendingRequestRef[];
  onAdd:    () => void;
  onEdit:   (item: EmployeeFamily) => void;
  onDelete: (id: string) => void;
}) {
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const hasPending = (id: string) =>
    pendingRequests.some(r => r.entityType === "family" && r.targetId === id);
  const hasPendingAdd = pendingRequests.some(
    r => r.entityType === "family" && r.action === "add"
  );

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2 font-medium text-foreground">
          {icon}
          {title}
          <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs text-foreground">
            {items.length}
          </span>
          {hasPendingAdd && <PendingBadge />}
        </div>
        {showEdit && (
          <Button size="sm" variant="outline" onClick={onAdd} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            {isOwnProfile ? "Хүсэлт гаргах" : "Нэмэх"}
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground text-center">Бүртгэл байхгүй</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map(item => (
            <li key={item.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-sm text-foreground">{item.name}</span>
                  <RelBadge type={item.relationType} />
                  {hasPending(item.id) && <PendingBadge />}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                  {item.birthYear  && <span>Төрсөн он: {item.birthYear}</span>}
                  {item.birthPlace && <span>Төрсөн газар: {item.birthPlace}</span>}
                  {item.occupation && <span>Мэргэжил/ажил: {item.occupation}</span>}
                </div>
              </div>
              {showEdit && (
                <div className="flex shrink-0 gap-1">
                  <button
                    onClick={() => onEdit(item)}
                    className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setDeleteId(item.id)}
                    className="rounded p-1.5 text-muted-foreground hover:text-danger-emphasis hover:bg-destructive/10 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={v => { if (!v) setDeleteId(null); }}
        title={isOwnProfile ? "Устгах хүсэлт илгээх үү?" : "Устгах уу?"}
        description={isOwnProfile ? "HR батласны дараа устгагдана." : "Энэ бүртгэлийг устгах уу? Буцаах боломжгүй."}
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={async () => {
          if (!deleteId) return;
          await onDelete(deleteId);
          setDeleteId(null);
        }}
      />
    </div>
  );
}

// ── Family dialog ─────────────────────────────────────────────

function FamilyDialog({
  open, initial, isOwnProfile, onClose, onSave,
}: {
  open:          boolean;
  initial:       FamilyForm;
  isOwnProfile?: boolean;
  onClose:       () => void;
  onSave:        (data: FamilyForm) => Promise<void>;
}) {
  const [form, setForm] = useState<FamilyForm>(initial);
  const [pending, start] = useTransition();

  useEffect(() => { if (open) setForm(initial); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: keyof FamilyForm, v: string) => setForm(f => ({ ...f, [k]: v }));

  const relationOptions =
    FAMILY_RELATIONS_BY_CATEGORY[form.category as keyof typeof FAMILY_RELATIONS_BY_CATEGORY] ?? [];

  const categoryLabel = form.category === "ger_bul" ? "Гэр бүл" : "Садан төрөл";
  const dialogTitle   = form.id
    ? `${categoryLabel} — мэдээлэл засах`
    : `${categoryLabel} нэмэх`;
  const dialogDesc    = form.category === "ger_bul"
    ? "Эхнэр, нөхөр, хүүхдийн мэдээлэл бүртгэх"
    : "Эцэг, эх, ах, эгч, авга, нагац зэрэг садан төрлийн мэдээлэл бүртгэх";

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription>{dialogDesc}</DialogDescription>
        </DialogHeader>

        {isOwnProfile && (
          <p className="text-xs text-warning-emphasis bg-warning-subtle rounded-lg px-3 py-2">
            Өөрчлөлт нь HR батласны дараа хэрэгжинэ.
          </p>
        )}

        <div className="space-y-4 py-1">
          <div className="space-y-1.5">
            <Label>Хамаарал <span className="text-danger-emphasis">*</span></Label>
            <Select value={form.relationType} onValueChange={v => set("relationType", v)}>
              <SelectTrigger>
                <SelectValue placeholder="Сонгох..." />
              </SelectTrigger>
              <SelectContent>
                {relationOptions.map(r => (
                  <SelectItem key={r} value={r}>
                    {FAMILY_RELATION_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Овог нэр <span className="text-danger-emphasis">*</span></Label>
            <Input
              value={form.name}
              onChange={e => set("name", e.target.value)}
              placeholder="Овог нэр"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Төрсөн он</Label>
              <Input
                value={form.birthYear}
                onChange={e => set("birthYear", e.target.value)}
                placeholder="1990"
                type="number"
                min={1900}
                max={2100}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Төрсөн газар</Label>
              <Input
                value={form.birthPlace}
                onChange={e => set("birthPlace", e.target.value)}
                placeholder="Улаанбаатар"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Мэргэжил / ажил</Label>
            <Input
              value={form.occupation}
              onChange={e => set("occupation", e.target.value)}
              placeholder="Инженер, сурагч..."
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>Цуцлах</Button>
          <Button
            onClick={() => start(async () => { await onSave(form); })}
            disabled={pending || !form.name || !form.relationType}
          >
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isOwnProfile ? "Хүсэлт илгээх" : "Хадгалах"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Children section ──────────────────────────────────────────

function ChildrenSection({
  items, showEdit, isOwnProfile, pendingRequests, onAdd, onEdit, onDelete,
}: {
  items:           EmployeeChild[];
  showEdit:        boolean;
  isOwnProfile?:   boolean;
  pendingRequests: PendingRequestRef[];
  onAdd:    () => void;
  onEdit:   (item: EmployeeChild) => void;
  onDelete: (id: string) => void;
}) {
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const hasPending = (id: string) =>
    pendingRequests.some(r => r.entityType === "children" && r.targetId === id);
  const hasPendingAdd = pendingRequests.some(
    r => r.entityType === "children" && r.action === "add"
  );

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <Baby className="h-4 w-4 text-primary" />
          Хүүхэд
          <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs text-foreground">
            {items.length}
          </span>
          {hasPendingAdd && <PendingBadge />}
        </div>
        {showEdit && (
          <Button size="sm" variant="outline" onClick={onAdd} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            {isOwnProfile ? "Хүсэлт гаргах" : "Нэмэх"}
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground text-center">Бүртгэл байхгүй</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map(item => (
            <li key={item.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-sm text-foreground">
                    {item.lastName} {item.firstName}
                  </span>
                  <GenderBadge gender={item.gender} />
                  {item.isForeign && <StatusBadge variant="warning" label="Гадаад" />}
                  {hasPending(item.id) && <PendingBadge />}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                  {item.birthDate && <span>Нас: {fmtAgeYMD(item.birthDate)}</span>}
                  {item.birthDate && <span>Төрсөн: {item.birthDate}</span>}
                  {item.isForeign
                    ? item.foreignDocumentNumber && <span>Гадаад: {item.foreignDocumentNumber}</span>
                    : item.registrationNo && <span>Рег: {item.registrationNo}</span>}
                </div>
              </div>
              {showEdit && (
                <div className="flex shrink-0 gap-1">
                  <button
                    onClick={() => onEdit(item)}
                    className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setDeleteId(item.id)}
                    className="rounded p-1.5 text-muted-foreground hover:text-danger-emphasis hover:bg-destructive/10 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={v => { if (!v) setDeleteId(null); }}
        title={isOwnProfile ? "Устгах хүсэлт илгээх үү?" : "Устгах уу?"}
        description={isOwnProfile ? "HR батласны дараа устгагдана." : "Энэ бүртгэлийг устгах уу? Буцаах боломжгүй."}
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={async () => {
          if (!deleteId) return;
          await onDelete(deleteId);
          setDeleteId(null);
        }}
      />
    </div>
  );
}

// ── Children dialog ───────────────────────────────────────────

function ChildDialog({
  open, initial, isOwnProfile, onClose, onSave,
}: {
  open:          boolean;
  initial:       ChildForm;
  isOwnProfile?: boolean;
  onClose:       () => void;
  onSave:        (data: ChildForm) => Promise<void>;
}) {
  const [form, setForm] = useState<ChildForm>(initial);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (open) setForm(initial);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const setField = (k: keyof ChildForm, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleRegChange = (val: string) => {
    const trimmed = val.toUpperCase().slice(0, 10);
    const parsed  = trimmed.length === 10 ? parseRegisterNo(trimmed) : null;
    setForm(f => ({
      ...f,
      registrationNo:  trimmed,
      parsedBirthDate: parsed ? toDateInputValue(parsed.birthDate) : null,
      parsedGender:    parsed ? parsed.gender : null,
    }));
  };

  // Монгол/Гадаад солих — register/баримтын дугаарыг цэвэрлэнэ
  const switchForeign = (next: boolean) => {
    setForm(f => ({
      ...f,
      isForeign: next,
      ...(next
        ? { registrationNo: "", parsedBirthDate: null, parsedGender: null }
        : { foreignDocumentNumber: "" }),
    }));
  };

  const isEdit = !!initial.id;
  const foreignMissing = form.isForeign && (!form.birthDate || !form.gender);
  // Монгол: register заавал бөгөөд зөв (parse амжилттай → parsedBirthDate утгатай)
  const mongolianRegisterInvalid = !form.isForeign && !form.parsedBirthDate;

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Хүүхдийн мэдээлэл засах" : "Хүүхэд нэмэх"}</DialogTitle>
          <DialogDescription>
            Монгол иргэн бол регистрийн дугаараас төрсөн огноо, хүйс автоматаар тодорхойлогдоно.
          </DialogDescription>
        </DialogHeader>

        {isOwnProfile && (
          <p className="text-xs text-warning-emphasis bg-warning-subtle rounded-lg px-3 py-2">
            Өөрчлөлт нь HR батласны дараа хэрэгжинэ.
          </p>
        )}

        <div className="space-y-4 py-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Овог <span className="text-danger-emphasis">*</span></Label>
              <Input
                value={form.lastName}
                onChange={e => setField("lastName", e.target.value)}
                placeholder="Овог"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Нэр <span className="text-danger-emphasis">*</span></Label>
              <Input
                value={form.firstName}
                onChange={e => setField("firstName", e.target.value)}
                placeholder="Нэр"
              />
            </div>
          </div>

          {/* Монгол / Гадаад иргэн сонголт */}
          <div className="space-y-1.5">
            <Label>Иргэний төрөл</Label>
            <div className="flex items-center gap-2.5">
              <span className={`text-sm font-medium transition-colors ${!form.isForeign ? "text-primary" : "text-muted-foreground"}`}>
                Монгол
              </span>
              <Switch checked={form.isForeign} onCheckedChange={switchForeign} />
              <span className={`text-sm font-medium transition-colors ${form.isForeign ? "text-primary" : "text-muted-foreground"}`}>
                Гадаад
              </span>
            </div>
          </div>

          {!form.isForeign ? (
            <>
              <div className="space-y-1.5">
                <Label>Регистрийн дугаар <span className="text-danger-emphasis">*</span></Label>
                <Input
                  value={form.registrationNo}
                  onChange={e => handleRegChange(e.target.value)}
                  placeholder="УБ12345678"
                  maxLength={10}
                  className="font-mono uppercase"
                />
              </div>

              {/* Auto-parsed preview */}
              {(form.parsedBirthDate || form.parsedGender) && (
                <div className="flex items-center gap-4 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
                  {form.parsedBirthDate && (
                    <span className="text-muted-foreground">
                      Төрсөн огноо: <span className="font-medium text-foreground">{form.parsedBirthDate}</span>
                    </span>
                  )}
                  {form.parsedGender && (
                    <GenderBadge gender={form.parsedGender} />
                  )}
                </div>
              )}
              {form.registrationNo.length === 10 && !form.parsedBirthDate && (
                <p className="text-xs text-danger-emphasis">Регистрийн дугаар буруу формат байна.</p>
              )}
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label>Гадаад иргэний баримт бичгийн дугаар</Label>
                <Input
                  value={form.foreignDocumentNumber}
                  onChange={e => setField("foreignDocumentNumber", e.target.value)}
                  placeholder="Паспортын дугаар... (заавал биш)"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Төрсөн огноо <span className="text-danger-emphasis">*</span></Label>
                  <Input
                    type="date"
                    value={form.birthDate}
                    onChange={e => setField("birthDate", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Хүйс <span className="text-danger-emphasis">*</span></Label>
                  <Select value={form.gender} onValueChange={v => setField("gender", v)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Сонгох..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="male">Эрэгтэй</SelectItem>
                      <SelectItem value="female">Эмэгтэй</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>Цуцлах</Button>
          <Button
            onClick={() => start(async () => { await onSave(form); })}
            disabled={pending || !form.lastName || !form.firstName || foreignMissing || mongolianRegisterInvalid}
          >
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isOwnProfile ? "Хүсэлт илгээх" : "Хадгалах"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main tab ──────────────────────────────────────────────────

export function FamilyTab({
  profileId, canWrite, items, children, employeeGender, employeeFirstName,
  isOwnProfile, pendingRequests = [],
}: Props) {
  const router = useRouter();

  // Family dialog state
  const [familyDialogOpen, setFamilyDialogOpen] = useState(false);
  const [editingFamily, setEditingFamily] = useState<FamilyForm>({
    category: "ger_bul", relationType: "", name: "",
    birthYear: "", birthPlace: "", occupation: "",
  });

  // Children dialog state
  const [childDialogOpen, setChildDialogOpen] = useState(false);
  const [editingChild, setEditingChild] = useState<ChildForm>({
    isForeign: false, lastName: "", firstName: "", registrationNo: "",
    foreignDocumentNumber: "", birthDate: "", gender: "",
    parsedBirthDate: null, parsedGender: null,
  });

  const gerBul = items.filter(i => i.category === "ger_bul");
  const sadan  = items.filter(i => i.category === "sadan");

  const showEdit = canWrite || !!isOwnProfile;

  // ── Family handlers ──────────────────────────────────────────

  const openAddFamily = (category: string) => {
    setEditingFamily({ category, relationType: "", name: "", birthYear: "", birthPlace: "", occupation: "" });
    setFamilyDialogOpen(true);
  };

  const openEditFamily = (item: EmployeeFamily) => {
    setEditingFamily({
      id:           item.id,
      category:     item.category,
      relationType: item.relationType,
      name:         item.name,
      birthYear:    item.birthYear?.toString() ?? "",
      birthPlace:   item.birthPlace ?? "",
      occupation:   item.occupation ?? "",
    });
    setFamilyDialogOpen(true);
  };

  const handleSaveFamily = async (data: FamilyForm) => {
    if (isOwnProfile) {
      const action = data.id ? "update" : "add";
      const payload: Record<string, string | null> = {
        category:     data.category     || null,
        relationType: data.relationType || null,
        name:         data.name         || null,
        birthYear:    data.birthYear    || null,
        birthPlace:   data.birthPlace   || null,
        occupation:   data.occupation   || null,
      };
      const result = await requestEntityChange("family", action, data.id ?? null, payload);
      if (result.ok) {
        toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ.");
        setFamilyDialogOpen(false);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } else {
      const result = await upsertFamily(profileId, data);
      if (result.ok) {
        toast.success("Амжилттай хадгалагдлаа");
        setFamilyDialogOpen(false);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    }
  };

  const handleDeleteFamily = async (id: string) => {
    if (isOwnProfile) {
      const result = await requestEntityChange("family", "delete", id, {});
      if (result.ok) { toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ."); router.refresh(); }
      else toast.error(result.error);
    } else {
      const result = await deleteFamily(profileId, id);
      if (result.ok) { toast.success("Устгагдлаа"); router.refresh(); }
      else toast.error(result.error);
    }
  };

  // ── Children handlers ────────────────────────────────────────

  // Father: his first name is the child's овог. Otherwise (U-03) reuse the previous child's овог —
  // siblings usually share it — the youngest child's when birth dates are known.
  const previousChildLastName = [...children]
    .filter((c) => c.lastName?.trim())
    .sort((a, b) => String(a.birthDate ?? "").localeCompare(String(b.birthDate ?? "")))
    .at(-1)?.lastName ?? "";
  const defaultLastName = employeeGender === "male" ? (employeeFirstName ?? "") : previousChildLastName;

  const openAddChild = () => {
    setEditingChild({
      isForeign: false, lastName: defaultLastName, firstName: "", registrationNo: "",
      foreignDocumentNumber: "", birthDate: "", gender: "",
      parsedBirthDate: null, parsedGender: null,
    });
    setChildDialogOpen(true);
  };

  const openEditChild = (item: EmployeeChild) => {
    const reg = item.registrationNo ?? "";
    const parsed = !item.isForeign && reg.length === 10 ? parseRegisterNo(reg) : null;
    setEditingChild({
      id:             item.id,
      isForeign:      item.isForeign ?? false,
      lastName:       item.lastName,
      firstName:      item.firstName,
      registrationNo: reg,
      foreignDocumentNumber: item.foreignDocumentNumber ?? "",
      birthDate:      item.birthDate ?? "",
      gender:         (item.gender as "male" | "female" | null) ?? "",
      parsedBirthDate: parsed ? toDateInputValue(parsed.birthDate) : (item.birthDate ?? null),
      parsedGender:    parsed ? parsed.gender : (item.gender as "male" | "female" | null ?? null),
    });
    setChildDialogOpen(true);
  };

  const handleSaveChild = async (data: ChildForm) => {
    // Эцсийн эх сурвалж: Монгол бол register parse; Гадаад бол гараар оруулсан огноо/хүйс
    const birthDate = data.isForeign ? (data.birthDate || undefined) : (data.parsedBirthDate ?? undefined);
    const gender    = data.isForeign ? (data.gender    || undefined) : (data.parsedGender    ?? undefined);

    if (isOwnProfile) {
      const action = data.id ? "update" : "add";
      const payload: Record<string, string | null> = {
        lastName:              data.lastName       || null,
        firstName:             data.firstName      || null,
        registrationNo:        data.isForeign ? null : (data.registrationNo || null),
        isForeign:             data.isForeign ? "true" : "false",
        foreignDocumentNumber: data.isForeign ? (data.foreignDocumentNumber || null) : null,
        birthDate:             birthDate           ?? null,
        gender:                gender              ?? null,
      };
      const result = await requestEntityChange("children", action, data.id ?? null, payload);
      if (result.ok) {
        toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ.");
        setChildDialogOpen(false);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } else {
      const result = await upsertChild(profileId, {
        id:             data.id,
        isForeign:      data.isForeign,
        lastName:       data.lastName,
        firstName:      data.firstName,
        registrationNo: data.isForeign ? undefined : (data.registrationNo || undefined),
        foreignDocumentNumber: data.isForeign ? (data.foreignDocumentNumber || undefined) : undefined,
        birthDate,
        gender,
      });
      if (result.ok) {
        toast.success("Амжилттай хадгалагдлаа");
        setChildDialogOpen(false);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    }
  };

  const handleDeleteChild = async (id: string) => {
    if (isOwnProfile) {
      const result = await requestEntityChange("children", "delete", id, {});
      if (result.ok) { toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ."); router.refresh(); }
      else toast.error(result.error);
    } else {
      const result = await deleteChild(profileId, id);
      if (result.ok) { toast.success("Устгагдлаа"); router.refresh(); }
      else toast.error(result.error);
    }
  };

  return (
    <div className="space-y-5">
      <FamilySection
        title="Гэр бүл"
        icon={<Users className="h-4 w-4 text-primary" />}
        items={gerBul}
        showEdit={showEdit}
        isOwnProfile={isOwnProfile}
        pendingRequests={pendingRequests}
        onAdd={() => openAddFamily("ger_bul")}
        onEdit={openEditFamily}
        onDelete={handleDeleteFamily}
      />

      <ChildrenSection
        items={children}
        showEdit={showEdit}
        isOwnProfile={isOwnProfile}
        pendingRequests={pendingRequests}
        onAdd={openAddChild}
        onEdit={openEditChild}
        onDelete={handleDeleteChild}
      />

      <FamilySection
        title="Садан төрөл"
        icon={<Users className="h-4 w-4 text-muted-foreground" />}
        items={sadan}
        showEdit={showEdit}
        isOwnProfile={isOwnProfile}
        pendingRequests={pendingRequests}
        onAdd={() => openAddFamily("sadan")}
        onEdit={openEditFamily}
        onDelete={handleDeleteFamily}
      />

      <FamilyDialog
        open={familyDialogOpen}
        initial={editingFamily}
        isOwnProfile={isOwnProfile}
        onClose={() => setFamilyDialogOpen(false)}
        onSave={handleSaveFamily}
      />

      <ChildDialog
        open={childDialogOpen}
        initial={editingChild}
        isOwnProfile={isOwnProfile}
        onClose={() => setChildDialogOpen(false)}
        onSave={handleSaveChild}
      />
    </div>
  );
}
