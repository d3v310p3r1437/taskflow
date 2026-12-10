"use client";

import { useState, useTransition, useEffect } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X, Loader2, Users, Check, ChevronDown, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { getFolderShares, getFolderFormData, setFolderShares } from "@/server/actions/file-repository";
import type { FolderShareItem, FolderFormData } from "@/server/actions/file-repository";

interface FolderSharesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId: string;
  folderName: string;
}

type Target = FolderShareItem;

function MultiSelect({
  options,
  value,
  onChange,
  placeholder,
}: {
  options: { id: string; label: string }[];
  value: string[];
  onChange: (ids: string[]) => void;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.filter((o) => value.includes(o.id));

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  return (
    <div className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen((o) => !o);
          }
        }}
        className="flex min-h-9 w-full cursor-pointer items-center justify-between rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground hover:bg-muted/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
      >
        <span className="flex min-w-0 flex-1 flex-wrap gap-1">
          {selected.length === 0 ? (
            <span className="text-muted-foreground">{placeholder}</span>
          ) : (
            selected.map((o) => (
              <span
                key={o.id}
                className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary"
              >
                {o.label}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(o.id);
                  }}
                  className="text-primary/70 hover:text-primary"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))
          )}
        </span>
        <ChevronDown
          className={cn(
            "ml-2 h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180"
          )}
        />
      </div>

      {open && (
        <div className="absolute z-50 mt-1 max-h-48 w-full overflow-auto rounded-md border border-border bg-card shadow-md">
          {options.length === 0 ? (
            <p className="p-3 text-center text-xs text-muted-foreground">Өгөгдөл байхгүй</p>
          ) : (
            options.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => toggle(o.id)}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted"
              >
                <span
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded border border-input",
                    value.includes(o.id) && "border-primary bg-primary text-primary-foreground"
                  )}
                >
                  {value.includes(o.id) && <Check className="h-3 w-3" />}
                </span>
                <span className="min-w-0 truncate">{o.label}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function FolderSharesDialog({
  open,
  onOpenChange,
  folderId,
  folderName,
}: FolderSharesDialogProps) {
  const [formData, setFormData] = useState<FolderFormData | null>(null);
  const [loading, setLoading] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Selected IDs per type
  const [unitIds, setUnitIds] = useState<string[]>([]);
  const [positionIds, setPositionIds] = useState<string[]>([]);
  const [userIds, setUserIds] = useState<string[]>([]);

  const totalCount = unitIds.length + positionIds.length + userIds.length;

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    Promise.all([getFolderFormData(), getFolderShares(folderId)])
      .then(([fd, shares]) => {
        setFormData(fd);
        setUnitIds(shares.filter((s) => s.targetType === "unit").map((s) => s.targetId));
        setPositionIds(shares.filter((s) => s.targetType === "position").map((s) => s.targetId));
        setUserIds(shares.filter((s) => s.targetType === "user").map((s) => s.targetId));
      })
      .finally(() => setLoading(false));
  }, [open, folderId]);

  function handleClose(v: boolean) {
    if (!isPending) onOpenChange(v);
  }

  function handleSave() {
    const targets: Target[] = [
      ...unitIds.map((id) => ({ targetType: "unit" as const, targetId: id })),
      ...positionIds.map((id) => ({ targetType: "position" as const, targetId: id })),
      ...userIds.map((id) => ({ targetType: "user" as const, targetId: id })),
    ];

    startTransition(async () => {
      const result = await setFolderShares({ folderId, targets });
      if (result.ok) {
        toast.success("Хавтасын хандалт хадгалагдлаа.");
        handleClose(false);
      } else {
        toast.error(result.error);
      }
    });
  }

  function handleClear() {
    setUnitIds([]);
    setPositionIds([]);
    setUserIds([]);
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close
            disabled={isPending}
            className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"
          >
            <X className="h-4 w-4" />
          </Dialog.Close>

          <div className="flex items-center gap-2 mb-1">
            <Users className="h-5 w-5 text-primary" />
            <Dialog.Title className="text-base font-semibold">Хандалт тохируулах</Dialog.Title>
          </div>
          <p className="mb-4 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">"{folderName}"</span> — хэн харах эрхтэй болохыг тохируулна.
          </p>

          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Inherit notice */}
              {totalCount === 0 && (
                <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  Тохиргоогүй бол эцэг хавтасын хандалтаас өвлөнө. Root хавтас тохиргоогүй бол зөвхөн{" "}
                  <span className="font-medium">files:manage</span> эрхтэй хэрэглэгч харна.
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Нэгж</label>
                <MultiSelect
                  options={(formData?.units ?? []).map((u) => ({ id: u.id, label: u.name }))}
                  value={unitIds}
                  onChange={setUnitIds}
                  placeholder="Нэгж сонгох..."
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Албан тушаал</label>
                <MultiSelect
                  options={(formData?.positions ?? []).map((p) => ({ id: p.id, label: p.name }))}
                  value={positionIds}
                  onChange={setPositionIds}
                  placeholder="Албан тушаал сонгох..."
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Ажилтан</label>
                <MultiSelect
                  options={(formData?.users ?? []).map((u) => ({ id: u.id, label: u.label }))}
                  value={userIds}
                  onChange={setUserIds}
                  placeholder="Ажилтан сонгох..."
                />
              </div>

              {totalCount > 0 && (
                <p className="text-xs text-muted-foreground">
                  Нийт{" "}
                  <span className="font-medium text-foreground">{totalCount}</span> target сонгогдсон.
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={isPending || totalCount === 0}
                  onClick={handleClear}
                  className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground hover:text-danger-emphasis hover:border-destructive/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Цэвэрлэх
                </button>
                <div className="flex gap-2">
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      disabled={isPending}
                      className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
                    >
                      Цуцлах
                    </button>
                  </Dialog.Close>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleSave}
                    className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Хадгалах
                  </button>
                </div>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
