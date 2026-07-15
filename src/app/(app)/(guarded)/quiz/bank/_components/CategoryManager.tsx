"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Pencil, ChevronUp, ChevronDown, Power } from "lucide-react";
import {
  createCategory,
  updateCategory,
  toggleCategoryActive,
  reorderCategory,
  type CategoryListItem,
} from "@/server/actions/quiz-questions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";

interface Props {
  categories: CategoryListItem[];
  onMutated?: () => Promise<void>;
}

function CategoryForm({
  initial,
  onDone,
  onCancel,
}: {
  initial?: { name: string; description: string };
  onDone: (data: { name: string; description: string }) => void;
  onCancel: () => void;
}) {
  const [name, setName]   = useState(initial?.name ?? "");
  const [desc, setDesc]   = useState(initial?.description ?? "");
  const [err, setErr]     = useState("");

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
      <div className="space-y-1">
        <label className="text-xs font-medium text-foreground">Нэр <span className="text-destructive">*</span></label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ангилалын нэр"
          className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        {err && <p className="text-xs text-destructive">{err}</p>}
      </div>
      <div className="space-y-1">
        <label className="text-xs font-medium text-foreground">Тайлбар</label>
        <input
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          placeholder="Сонголтоор"
          className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </div>
      <div className="flex gap-2 justify-end">
        <button
          onClick={onCancel}
          className="rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted transition-colors"
        >Цуцлах</button>
        <button
          onClick={() => {
            if (!name.trim()) { setErr("Нэр оруулна уу."); return; }
            onDone({ name: name.trim(), description: desc.trim() });
          }}
          className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >Хадгалах</button>
      </div>
    </div>
  );
}

export function CategoryManager({ categories, onMutated }: Props) {
  const [isPending, startTransition] = useTransition();
  const [showAdd, setShowAdd]        = useState(false);
  const [editingId, setEditingId]    = useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = useState<CategoryListItem | null>(null);

  function handleCreate(data: { name: string; description: string }) {
    startTransition(async () => {
      const res = await createCategory(data);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Ангилал нэмэгдлээ.");
      setShowAdd(false);
      await onMutated?.();
    });
  }

  function handleUpdate(id: string, data: { name: string; description: string }) {
    startTransition(async () => {
      const res = await updateCategory(id, data);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Хадгаллаа.");
      setEditingId(null);
      await onMutated?.();
    });
  }

  function handleReorder(id: string, dir: "up" | "down") {
    startTransition(async () => {
      const res = await reorderCategory(id, dir);
      if (!res.ok) { toast.error(res.error); return; }
      await onMutated?.();
    });
  }

  function handleToggle(cat: CategoryListItem) {
    startTransition(async () => {
      const res = await toggleCategoryActive(cat.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(cat.isActive ? "Идэвхгүй болгогдлоо." : "Идэвхтэй болгогдлоо.");
      setToggleTarget(null);
      await onMutated?.();
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">Ангилалууд</h3>
        {!showAdd && (
          <button
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Нэмэх
          </button>
        )}
      </div>

      {showAdd && (
        <CategoryForm
          onDone={handleCreate}
          onCancel={() => setShowAdd(false)}
        />
      )}

      {categories.length === 0 && !showAdd && (
        <p className="text-xs text-muted-foreground py-2 text-center">Ангилал байхгүй байна.</p>
      )}

      <div className="space-y-1">
        {categories.map((cat, idx) => (
          <div key={cat.id}>
            {editingId === cat.id ? (
              <CategoryForm
                initial={{ name: cat.name, description: cat.description ?? "" }}
                onDone={(data) => handleUpdate(cat.id, data)}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <div className={`flex items-center gap-2 rounded-lg border border-border px-3 py-2 ${!cat.isActive ? "opacity-50" : ""}`}>
                <div className="flex flex-col gap-0.5">
                  <button
                    disabled={idx === 0 || isPending}
                    onClick={() => handleReorder(cat.id, "up")}
                    className="text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <ChevronUp className="h-3 w-3" />
                  </button>
                  <button
                    disabled={idx === categories.length - 1 || isPending}
                    onClick={() => handleReorder(cat.id, "down")}
                    className="text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <ChevronDown className="h-3 w-3" />
                  </button>
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate text-foreground">{cat.name}</p>
                  {cat.description && (
                    <p className="text-xs text-muted-foreground truncate">{cat.description}</p>
                  )}
                </div>

                <span className="text-xs text-muted-foreground shrink-0">{cat.questionCount} асуулт</span>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setEditingId(cat.id)}
                    className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    title="Засах"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setToggleTarget(cat)}
                    className={`rounded p-1 transition-colors ${cat.isActive ? "text-muted-foreground hover:text-amber-600" : "text-amber-600 hover:text-foreground"}`}
                    title={cat.isActive ? "Идэвхгүй болгох" : "Идэвхтэй болгох"}
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {toggleTarget && (
        <ConfirmDialog
          open
          onOpenChange={(v) => { if (!v) setToggleTarget(null); }}
          title={toggleTarget.isActive ? "Идэвхгүй болгох уу?" : "Идэвхтэй болгох уу?"}
          description={`"${toggleTarget.name}" ангилалын төлөвийг өөрчлөх үү?`}
          confirmLabel={toggleTarget.isActive ? "Идэвхгүй болгох" : "Идэвхтэй болгох"}
          variant={toggleTarget.isActive ? "destructive" : "default"}
          onConfirm={() => handleToggle(toggleTarget)}
        />
      )}
    </div>
  );
}
