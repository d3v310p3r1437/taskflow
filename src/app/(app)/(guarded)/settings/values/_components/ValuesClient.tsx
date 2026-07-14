"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Check, X, ChevronUp, ChevronDown, Eye, EyeOff, Loader2, Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmojiPicker } from "@/components/shared/EmojiPicker";
import {
  createOrgValue,
  updateOrgValue,
  toggleOrgValueActive,
  reorderOrgValues,
} from "@/server/actions/org-values";
import type { OrgValueItem } from "@/server/actions/org-values";
import { cn } from "@/lib/utils";

interface Props {
  initialValues: OrgValueItem[];
}

interface FormState {
  name:        string;
  description: string;
  icon:        string;
  color:       string;
}

const EMPTY_FORM: FormState = { name: "", description: "", icon: "", color: "#6366f1" };

export function ValuesClient({ initialValues }: Props) {
  const [values,          setValues]          = useState<OrgValueItem[]>(initialValues);
  const [showForm,        setShowForm]        = useState(false);
  const [editId,          setEditId]          = useState<string | null>(null);
  const [form,            setForm]            = useState<FormState>(EMPTY_FORM);
  const [toggleId,        setToggleId]        = useState<string | null>(null);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function openCreate() {
    setEditId(null);
    setForm(EMPTY_FORM);
    setEmojiPickerOpen(false);
    setShowForm(true);
  }

  function openEdit(v: OrgValueItem) {
    setEditId(v.id);
    setForm({ name: v.name, description: v.description ?? "", icon: v.icon ?? "", color: v.color ?? "#6366f1" });
    setEmojiPickerOpen(false);
    setShowForm(true);
  }

  function cancelForm() {
    setShowForm(false);
    setEditId(null);
    setEmojiPickerOpen(false);
    setForm(EMPTY_FORM);
  }

  function handleSubmit() {
    if (!form.name.trim()) {
      toast.error("Нэр оруулна уу.");
      return;
    }
    startTransition(async () => {
      const data = {
        name:        form.name.trim(),
        description: form.description.trim() || undefined,
        icon:        form.icon.trim() || undefined,
        color:       form.color || undefined,
      };

      if (editId) {
        const result = await updateOrgValue(editId, data);
        if (!result.ok) { toast.error(result.error); return; }
        setValues((prev) => prev.map((v) => v.id === editId ? result.data : v));
        toast.success("Үнэт зүйл шинэчлэгдлээ.");
      } else {
        const result = await createOrgValue(data);
        if (!result.ok) { toast.error(result.error); return; }
        setValues((prev) => [...prev, result.data]);
        toast.success("Үнэт зүйл нэмэгдлээ.");
      }
      cancelForm();
    });
  }

  function handleToggle(id: string) {
    startTransition(async () => {
      const result = await toggleOrgValueActive(id);
      if (!result.ok) { toast.error(result.error); setToggleId(null); return; }
      setValues((prev) => prev.map((v) => v.id === id ? { ...v, isActive: !v.isActive } : v));
      setToggleId(null);
    });
  }

  function moveUp(idx: number) {
    if (idx === 0) return;
    const next = [...values];
    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
    setValues(next);
    startTransition(async () => {
      const result = await reorderOrgValues(next.map((v) => v.id));
      if (!result.ok) toast.error(result.error);
    });
  }

  function moveDown(idx: number) {
    if (idx === values.length - 1) return;
    const next = [...values];
    [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
    setValues(next);
    startTransition(async () => {
      const result = await reorderOrgValues(next.map((v) => v.id));
      if (!result.ok) toast.error(result.error);
    });
  }

  return (
    <div className="space-y-4">
      {/* Add form */}
      {showForm && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <p className="text-sm font-semibold">{editId ? "Үнэт зүйл засах" : "Шинэ үнэт зүйл"}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="val-name" className="text-xs">Нэр *</Label>
              <Input
                id="val-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Хамтын ажиллагаа"
                maxLength={100}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Эможи</Label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setEmojiPickerOpen((v) => !v)}
                  className="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-background px-3 text-sm hover:bg-muted/50 transition-colors"
                >
                  {form.icon ? (
                    <span className="text-lg leading-none">{form.icon}</span>
                  ) : (
                    <Smile className="h-4 w-4 text-muted-foreground" />
                  )}
                  <span className="flex-1 text-left text-muted-foreground truncate">
                    {form.icon ? form.icon : "Эможи сонгох..."}
                  </span>
                  {form.icon && (
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => { e.stopPropagation(); setForm((f) => ({ ...f, icon: "" })); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); setForm((f) => ({ ...f, icon: "" })); } }}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
                <EmojiPicker
                  open={emojiPickerOpen}
                  onSelect={(e) => setForm((f) => ({ ...f, icon: e }))}
                  onClose={() => setEmojiPickerOpen(false)}
                  className="top-full mt-1 left-0"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="val-desc" className="text-xs">Тайлбар</Label>
              <Input
                id="val-desc"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Богино тайлбар..."
                maxLength={300}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="val-color" className="text-xs">Өнгө</Label>
              <div className="flex items-center gap-2">
                <input
                  id="val-color"
                  type="color"
                  value={form.color}
                  onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
                  className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent p-1"
                />
                <Input
                  value={form.color}
                  onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
                  placeholder="#6366f1"
                  maxLength={20}
                  className="font-mono text-xs"
                />
              </div>
            </div>
          </div>
          <div className="flex gap-2 justify-end pt-1">
            <Button variant="outline" size="sm" onClick={cancelForm} disabled={isPending}>
              <X className="h-3.5 w-3.5 mr-1" /> Болих
            </Button>
            <Button size="sm" onClick={handleSubmit} disabled={isPending}>
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Check className="h-3.5 w-3.5 mr-1" />}
              Хадгалах
            </Button>
          </div>
        </div>
      )}

      {/* Values list */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <p className="text-sm font-medium text-muted-foreground">{values.length} үнэт зүйл</p>
          {!showForm && (
            <Button size="sm" onClick={openCreate} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Нэмэх
            </Button>
          )}
        </div>

        {values.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            Одоогоор үнэт зүйл тохируулаагүй байна.
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {values.map((v, idx) => (
              <li
                key={v.id}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 transition-colors",
                  !v.isActive && "opacity-50",
                )}
              >
                {/* Color dot + icon */}
                <span
                  className="flex-shrink-0 h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium text-white"
                  style={{ backgroundColor: v.color ?? "var(--accent)" }}
                >
                  {v.icon || v.name.charAt(0).toUpperCase()}
                </span>

                {/* Name + description */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium leading-tight truncate">{v.name}</p>
                  {v.description && (
                    <p className="text-xs text-muted-foreground truncate">{v.description}</p>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => moveUp(idx)}
                    disabled={idx === 0 || isPending}
                    title="Дээш"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => moveDown(idx)}
                    disabled={idx === values.length - 1 || isPending}
                    title="Доош"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => openEdit(v)}
                    title="Засах"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn("h-7 w-7", v.isActive ? "text-muted-foreground" : "text-green-600")}
                    onClick={() => setToggleId(v.id)}
                    title={v.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
                  >
                    {v.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Confirm toggle */}
      <ConfirmDialog
        open={!!toggleId}
        onOpenChange={(open) => { if (!open) setToggleId(null); }}
        title={toggleId && values.find((v) => v.id === toggleId)?.isActive
          ? "Үнэт зүйлийг идэвхгүй болгох уу?"
          : "Үнэт зүйлийг идэвхжүүлэх үү?"}
        description={toggleId && values.find((v) => v.id === toggleId)?.isActive
          ? "Идэвхгүй үнэт зүйл магтаалын формд харагдахгүй."
          : "Идэвхжүүлсэн үнэт зүйл магтаалын формд харагдана."}
        confirmLabel="Тийм"
        onConfirm={() => { if (toggleId) handleToggle(toggleId); }}
      />
    </div>
  );
}
