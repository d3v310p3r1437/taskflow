"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, Users, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared";
import { upsertFamily, deleteFamily } from "@/server/actions/employee-extra";
import {
  FAMILY_CATEGORIES,
  FAMILY_CATEGORY_LABELS,
  FAMILY_RELATION_TYPES,
  FAMILY_RELATION_LABELS,
} from "@/db/schema/employee-extra";
import type { EmployeeFamily } from "@/db/schema";

interface Props {
  profileId: string;
  canWrite:  boolean;
  items:     EmployeeFamily[];
}

type FormState = {
  id?:          string;
  category:     string;
  relationType: string;
  name:         string;
  birthYear:    string;
  birthPlace:   string;
  occupation:   string;
};

const EMPTY: FormState = {
  category: "ger_bul", relationType: "", name: "",
  birthYear: "", birthPlace: "", occupation: "",
};

// ── Small badge ───────────────────────────────────────────────

function RelBadge({ type }: { type: string }) {
  const label = FAMILY_RELATION_LABELS[type as keyof typeof FAMILY_RELATION_LABELS] ?? type;
  return (
    <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      {label}
    </span>
  );
}

// ── Section list ──────────────────────────────────────────────

function FamilySection({
  title,
  icon,
  items,
  canWrite,
  onAdd,
  onEdit,
  onDelete,
}: {
  title:    string;
  icon:     React.ReactNode;
  items:    EmployeeFamily[];
  canWrite: boolean;
  onAdd:    () => void;
  onEdit:   (item: EmployeeFamily) => void;
  onDelete: (id: string) => void;
}) {
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="rounded-xl border border-border bg-card">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2 font-medium text-foreground">
          {icon}
          {title}
          <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            {items.length}
          </span>
        </div>
        {canWrite && (
          <Button size="sm" variant="outline" onClick={onAdd} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            Нэмэх
          </Button>
        )}
      </div>

      {/* List */}
      {items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground text-center">
          Бүртгэл байхгүй
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-sm text-foreground">{item.name}</span>
                  <RelBadge type={item.relationType} />
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                  {item.birthYear && <span>Төрсөн он: {item.birthYear}</span>}
                  {item.birthPlace && <span>Төрсөн газар: {item.birthPlace}</span>}
                  {item.occupation && <span>Мэргэжил/ажил: {item.occupation}</span>}
                </div>
              </div>
              {canWrite && (
                <div className="flex shrink-0 gap-1">
                  <button
                    onClick={() => onEdit(item)}
                    className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setDeleteId(item.id)}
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

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={v => { if (!v) setDeleteId(null); }}
        title="Устгах уу?"
        description="Энэ бүртгэлийг устгах уу? Буцаах боломжгүй."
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

// ── Dialog ────────────────────────────────────────────────────

function FamilyDialog({
  open,
  initial,
  onClose,
  onSave,
}: {
  open:    boolean;
  initial: FormState;
  onClose: () => void;
  onSave:  (data: FormState) => Promise<void>;
}) {
  const [form, setForm] = useState<FormState>(initial);
  const [pending, start] = useTransition();

  // reset when dialog opens with new initial
  const handleOpen = (o: boolean) => {
    if (o) setForm(initial);
  };

  const set = (k: keyof FormState, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = () => {
    start(async () => {
      await onSave(form);
    });
  };

  return (
    <Dialog open={open} onOpenChange={v => { handleOpen(v); if (!v) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{form.id ? "Мэдээлэл засах" : "Гэр бүл / Садан нэмэх"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Category */}
          <div className="space-y-1.5">
            <Label>Ангилал</Label>
            <Select value={form.category} onValueChange={v => set("category", v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FAMILY_CATEGORIES.map(c => (
                  <SelectItem key={c} value={c}>{FAMILY_CATEGORY_LABELS[c]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Relation type */}
          <div className="space-y-1.5">
            <Label>Хамаарал <span className="text-destructive">*</span></Label>
            <Select value={form.relationType} onValueChange={v => set("relationType", v)}>
              <SelectTrigger>
                <SelectValue placeholder="Сонгох..." />
              </SelectTrigger>
              <SelectContent>
                {FAMILY_RELATION_TYPES.map(r => (
                  <SelectItem key={r} value={r}>{FAMILY_RELATION_LABELS[r]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Name */}
          <div className="space-y-1.5">
            <Label>Овог нэр <span className="text-destructive">*</span></Label>
            <Input value={form.name} onChange={e => set("name", e.target.value)} placeholder="Овог нэр" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Birth year */}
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
            {/* Birth place */}
            <div className="space-y-1.5">
              <Label>Төрсөн газар</Label>
              <Input
                value={form.birthPlace}
                onChange={e => set("birthPlace", e.target.value)}
                placeholder="Улаанбаатар"
              />
            </div>
          </div>

          {/* Occupation */}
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
          <Button onClick={handleSubmit} disabled={pending || !form.name || !form.relationType}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Хадгалах
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main tab ──────────────────────────────────────────────────

export function FamilyTab({ profileId, canWrite, items }: Props) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FormState>(EMPTY);

  const gerBul = items.filter(i => i.category === "ger_bul");
  const sadan  = items.filter(i => i.category === "sadan");

  const openAdd = (category: string) => {
    setEditing({ ...EMPTY, category });
    setDialogOpen(true);
  };

  const openEdit = (item: EmployeeFamily) => {
    setEditing({
      id:           item.id,
      category:     item.category,
      relationType: item.relationType,
      name:         item.name,
      birthYear:    item.birthYear?.toString() ?? "",
      birthPlace:   item.birthPlace ?? "",
      occupation:   item.occupation ?? "",
    });
    setDialogOpen(true);
  };

  const handleSave = async (data: FormState) => {
    const result = await upsertFamily(profileId, data);
    if (result.ok) {
      toast.success("Амжилттай хадгалагдлаа");
      setDialogOpen(false);
      router.refresh();
    } else {
      toast.error(result.error);
    }
  };

  const handleDelete = async (id: string): Promise<void> => {
    const result = await deleteFamily(profileId, id);
    if (result.ok) {
      toast.success("Устгагдлаа");
      router.refresh();
    } else {
      toast.error(result.error);
    }
  };

  return (
    <div className="space-y-5">
      <FamilySection
        title="Гэр бүл"
        icon={<Users className="h-4 w-4 text-primary" />}
        items={gerBul}
        canWrite={canWrite}
        onAdd={() => openAdd("ger_bul")}
        onEdit={openEdit}
        onDelete={handleDelete}
      />

      <FamilySection
        title="Садан төрөл"
        icon={<Users className="h-4 w-4 text-muted-foreground" />}
        items={sadan}
        canWrite={canWrite}
        onAdd={() => openAdd("sadan")}
        onEdit={openEdit}
        onDelete={handleDelete}
      />

      <FamilyDialog
        open={dialogOpen}
        initial={editing}
        onClose={() => setDialogOpen(false)}
        onSave={handleSave}
      />
    </div>
  );
}
