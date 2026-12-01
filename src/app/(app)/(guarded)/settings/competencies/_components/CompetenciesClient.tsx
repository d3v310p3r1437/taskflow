"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Check, X, ChevronUp, ChevronDown, Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import {
  createReviewCompetency,
  updateReviewCompetency,
  toggleReviewCompetencyActive,
  reorderReviewCompetencies,
} from "@/server/actions/review-competencies";
import type { ReviewCompetencyItem } from "@/server/actions/review-competencies";
import { cn } from "@/lib/utils";

interface Props {
  initialItems: ReviewCompetencyItem[];
}

interface FormState {
  name:        string;
  description: string;
}

const EMPTY_FORM: FormState = { name: "", description: "" };

const SUGGESTIONS = ["Хамтын ажиллагаа", "Санаачлага", "Харилцаа", "Мэргэшил", "Хариуцлага"];

export function CompetenciesClient({ initialItems }: Props) {
  const [items,    setItems]    = useState<ReviewCompetencyItem[]>(initialItems);
  const [showForm, setShowForm] = useState(false);
  const [editId,   setEditId]   = useState<string | null>(null);
  const [form,     setForm]     = useState<FormState>(EMPTY_FORM);
  const [toggleId, setToggleId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function openCreate() {
    setEditId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function openEdit(c: ReviewCompetencyItem) {
    setEditId(c.id);
    setForm({ name: c.name, description: c.description ?? "" });
    setShowForm(true);
  }

  function cancelForm() {
    setShowForm(false);
    setEditId(null);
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
      };

      if (editId) {
        const result = await updateReviewCompetency(editId, data);
        if (!result.ok) { toast.error(result.error); return; }
        setItems((prev) => prev.map((c) => c.id === editId ? result.data : c));
        toast.success("Ур чадвар шинэчлэгдлээ.");
      } else {
        const result = await createReviewCompetency(data);
        if (!result.ok) { toast.error(result.error); return; }
        setItems((prev) => [...prev, result.data]);
        toast.success("Ур чадвар нэмэгдлээ.");
      }
      cancelForm();
    });
  }

  function handleToggle(id: string) {
    startTransition(async () => {
      const result = await toggleReviewCompetencyActive(id);
      if (!result.ok) { toast.error(result.error); setToggleId(null); return; }
      setItems((prev) => prev.map((c) => c.id === id ? { ...c, isActive: !c.isActive } : c));
      setToggleId(null);
    });
  }

  function move(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[idx], next[target]] = [next[target], next[idx]];
    setItems(next);
    startTransition(async () => {
      const result = await reorderReviewCompetencies(next.map((c) => c.id));
      if (!result.ok) toast.error(result.error);
    });
  }

  return (
    <div className="space-y-4">
      {/* Form */}
      {showForm && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <p className="text-sm font-semibold">{editId ? "Ур чадвар засах" : "Шинэ ур чадвар"}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="comp-name" className="text-xs">Нэр *</Label>
              <Input
                id="comp-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Хамтын ажиллагаа"
                maxLength={200}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="comp-desc" className="text-xs">Тайлбар</Label>
              <Input
                id="comp-desc"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Богино тайлбар..."
                maxLength={500}
              />
            </div>
          </div>
          {!editId && (
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.filter((s) => !items.some((c) => c.name === s)).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, name: s }))}
                  className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors"
                >
                  + {s}
                </button>
              ))}
            </div>
          )}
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

      {/* List */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <p className="text-sm font-medium text-muted-foreground">{items.length} ур чадвар</p>
          {!showForm && (
            <Button size="sm" onClick={openCreate} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Нэмэх
            </Button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            Одоогоор ур чадвар тохируулаагүй байна.
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((c, idx) => (
              <li
                key={c.id}
                className={cn("flex items-center gap-3 px-4 py-3 transition-colors", !c.isActive && "opacity-50")}
              >
                <span className="flex-shrink-0 h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium bg-primary/10 text-foreground">
                  {c.name.charAt(0).toUpperCase()}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium leading-tight truncate">{c.name}</p>
                  {c.description && (
                    <p className="text-xs text-muted-foreground truncate">{c.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => move(idx, -1)} disabled={idx === 0 || isPending} title="Дээш">
                    <ChevronUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => move(idx, 1)} disabled={idx === items.length - 1 || isPending} title="Доош">
                    <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(c)} title="Засах">
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn("h-7 w-7", c.isActive ? "text-muted-foreground" : "text-success")}
                    onClick={() => setToggleId(c.id)}
                    title={c.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
                  >
                    {c.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={!!toggleId}
        onOpenChange={(open) => { if (!open) setToggleId(null); }}
        title={toggleId && items.find((c) => c.id === toggleId)?.isActive
          ? "Ур чадварыг идэвхгүй болгох уу?"
          : "Ур чадварыг идэвхжүүлэх үү?"}
        description={toggleId && items.find((c) => c.id === toggleId)?.isActive
          ? "Идэвхгүй ур чадвар шинэ 360° саналд харагдахгүй."
          : "Идэвхжүүлсэн ур чадвар 360° саналд харагдана."}
        confirmLabel="Тийм"
        onConfirm={() => { if (toggleId) handleToggle(toggleId); }}
      />
    </div>
  );
}
