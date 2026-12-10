"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Pencil, ChevronUp, ChevronDown, Power, Trash2 } from "lucide-react";
import {
  createCategory,
  updateCategory,
  toggleCategoryActive,
  deleteCategory,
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
        <label className="text-xs font-medium text-foreground">Нэр <span className="text-danger-emphasis">*</span></label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ангилалын нэр"
          className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        {err && <p className="text-xs text-danger-emphasis">{err}</p>}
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
  const [deleteTarget, setDeleteTarget] = useState<CategoryListItem | null>(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  const totalPages = Math.max(1, Math.ceil(categories.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const paginated = categories.slice(pageStart, pageStart + PAGE_SIZE);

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

  function handleDelete(cat: CategoryListItem) {
    startTransition(async () => {
      const res = await deleteCategory(cat.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Ангилал устгагдлаа.");
      setDeleteTarget(null);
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
        {paginated.map((cat, localIdx) => {
          const idx = pageStart + localIdx;
          return (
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
                    className={`rounded p-1 transition-colors ${cat.isActive ? "text-muted-foreground hover:text-warning" : "text-warning hover:text-foreground"}`}
                    title={cat.isActive ? "Идэвхгүй болгох" : "Идэвхтэй болгох"}
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setDeleteTarget(cat)}
                    disabled={cat.questionCount > 0 || isPending}
                    className="rounded p-1 text-muted-foreground transition-colors hover:text-danger-emphasis disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:text-muted-foreground"
                    title={cat.questionCount > 0 ? `${cat.questionCount} асуулттай тул устгах боломжгүй` : "Устгах"}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
          );
        })}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 border-t border-border">
          <span className="text-xs text-muted-foreground">
            {pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, categories.length)} / {categories.length}
          </span>
          <div className="flex items-center gap-1">
            <button
              disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}
              className="rounded px-2.5 py-1 text-xs border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Өмнөх
            </button>
            <span className="text-xs px-2">{currentPage} / {totalPages}</span>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setPage(currentPage + 1)}
              className="rounded px-2.5 py-1 text-xs border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Дараах
            </button>
          </div>
        </div>
      )}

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

      {deleteTarget && (
        <ConfirmDialog
          open
          onOpenChange={(v) => { if (!v) setDeleteTarget(null); }}
          title="Ангилал устгах уу?"
          description={`"${deleteTarget.name}" ангилалыг бүрмөсөн устгана. Буцаах боломжгүй.`}
          confirmLabel="Устгах"
          variant="destructive"
          onConfirm={() => handleDelete(deleteTarget)}
        />
      )}
    </div>
  );
}
