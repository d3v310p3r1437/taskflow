"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Plus, Trash2, X, Loader2, Users, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusBadge, ConfirmDialog, EmptyState, inputClass, DataCardField } from "@/components/shared";
import {
  addAssignment,
  removeAssignment,
  setPrimaryAssignment,
} from "@/server/actions/assignments";
import { addAssignmentSchema } from "@/lib/validators/assignments";
import type { OrgUnit } from "@/types";
import { UnitCombobox } from "@/components/shared/UnitCombobox";

// ── Types ────────────────────────────────────────────────────

export type AssignmentRow = {
  id: string;
  userId: string;
  orgUnitId: string;
  orgUnitName: string;
  positionId: string | null;
  positionName: string | null;
  isPrimary: boolean;
  isManager: boolean;
};

type PositionOption = {
  id: string;
  orgUnitId: string | null;
  name: string;
};

interface Props {
  userId: string;
  initialAssignments: AssignmentRow[];
  orgUnits: OrgUnit[];
  positions: PositionOption[];
  canEdit: boolean;
}

// ── Flat hierarchy for <select> ──────────────────────────────

type FlatUnit = { id: string; name: string; depth: number };

function buildFlatOptions(units: OrgUnit[]): FlatUnit[] {
  function recurse(parentId: string | null, depth: number): FlatUnit[] {
    return units
      .filter((u) => u.isActive && u.parentId === parentId)
      .sort((a, b) => a.orderIndex - b.orderIndex || a.name.localeCompare(b.name, "mn"))
      .flatMap((u) => [{ id: u.id, name: u.name, depth }, ...recurse(u.id, depth + 1)]);
  }
  return recurse(null, 0);
}

// ── Component ────────────────────────────────────────────────

export function AssignmentsSection({
  userId,
  initialAssignments,
  orgUnits,
  positions,
  canEdit,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<string | null>(null);

  // Dialog form state
  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [selectedPositionId, setSelectedPositionId] = useState("");
  const [isPrimary, setIsPrimary] = useState(false);
  const [isManager, setIsManager] = useState(false);
  const [formError, setFormError] = useState("");

  const flatUnits = buildFlatOptions(orgUnits);

  // Common (null) positions + positions scoped to the selected unit
  const unitPositions = selectedUnitId
    ? positions.filter((p) => p.orgUnitId === null || p.orgUnitId === selectedUnitId)
    : [];

  function handleUnitChange(unitId: string) {
    setSelectedUnitId(unitId);
    setSelectedPositionId("");
  }

  function resetForm() {
    setSelectedUnitId("");
    setSelectedPositionId("");
    setIsPrimary(false);
    setIsManager(false);
    setFormError("");
  }

  function handleDialogClose(open: boolean) {
    if (!open) resetForm();
    setDialogOpen(open);
  }

  function handleAdd() {
    setFormError("");
    const parsed = addAssignmentSchema.safeParse({
      orgUnitId:  selectedUnitId,
      positionId: selectedPositionId || undefined,
      isPrimary,
      isManager,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.");
      return;
    }
    startTransition(async () => {
      const result = await addAssignment(userId, parsed.data);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      handleDialogClose(false);
      router.refresh();
    });
  }

  function handleRemoveConfirm() {
    if (!removeTarget) return Promise.resolve();
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await removeAssignment(removeTarget, userId);
        if (!result.ok) setFormError(result.error);
        else router.refresh();
        setRemoveTarget(null);
        resolve();
      });
    });
  }

  function handleSetPrimary(id: string) {
    startTransition(async () => {
      const result = await setPrimaryAssignment(id, userId);
      if (!result.ok) alert(result.error);
      else router.refresh();
    });
  }

  const NBSP = "  ";

  // Үндсэн нүд / устгах товч — хүснэгт ба картад ижил.
  function renderPrimaryCell(a: AssignmentRow) {
    if (a.isPrimary) return <StatusBadge variant="success" label="Үндсэн" />;
    if (canEdit) {
      return (
        <button
          type="button"
          onClick={() => handleSetPrimary(a.id)}
          disabled={isPending}
          className="text-xs text-primary underline-offset-2 hover:underline disabled:opacity-50"
        >
          Үндсэн болгох
        </button>
      );
    }
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  function renderRemoveBtn(a: AssignmentRow) {
    if (!canEdit) return null;
    return (
      <button
        type="button"
        onClick={() => setRemoveTarget(a.id)}
        disabled={isPending}
        className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-danger-emphasis disabled:opacity-50"
        title="Устгах"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card p-6">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">Томилгоо</h2>
          <p className="text-sm text-muted-foreground">
            Хэрэглэгчийг хамаарах нэгж болон албан тушаалд бүртгэнэ
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            disabled={isPending}
            className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Нэмэх
          </button>
        )}
      </div>

      {!canEdit && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Томилгоо нь HR модулийн <strong className="font-medium text-foreground">Ажил эрхлэлт</strong> табаас автоматаар шинэчлэгдэнэ.
            {/* PC-20 (A): HR is the one place to edit assignments for people with an employee profile */}
            <Link href={`/hr/${userId}`} className="ml-1 font-medium text-primary hover:underline">
              Ажилтны хуудас руу очих →
            </Link>
          </span>
        </div>
      )}

      {/* Table */}
      {initialAssignments.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Томилгоо байхгүй"
          description="Хэрэглэгч ямар ч нэгжид бүртгэлгүй байна."
        />
      ) : (
        <>
          {/* Mobile: карт (<md) */}
          <div className="md:hidden divide-y divide-border rounded-lg border border-border">
            {initialAssignments.map((a) => {
              const removeBtn = renderRemoveBtn(a);
              return (
                <div key={a.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground">{a.orgUnitName}</p>
                    {removeBtn}
                  </div>
                  <div className="mt-2 border-t border-border pt-1">
                    <DataCardField label="Албан тушаал">{a.positionName ?? "—"}</DataCardField>
                    <DataCardField label="Үндсэн">{renderPrimaryCell(a)}</DataCardField>
                    <DataCardField label="Менежер">
                      {a.isManager ? <StatusBadge variant="info" label="Менежер" /> : "—"}
                    </DataCardField>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Хүснэгт (md-с дээш) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="pb-2 pr-4 font-medium">Нэгж</th>
                  <th className="pb-2 pr-4 font-medium">Албан тушаал</th>
                  <th className="pb-2 pr-4 font-medium">Үндсэн</th>
                  <th className="pb-2 pr-4 font-medium">Менежер</th>
                  {canEdit && <th className="pb-2" />}
                </tr>
              </thead>
              <tbody>
                {initialAssignments.map((a) => (
                  <tr key={a.id} className="border-b border-border/50 last:border-0">
                    <td className="py-2 pr-4 font-medium text-foreground">{a.orgUnitName}</td>
                    <td className="py-2 pr-4 text-muted-foreground">{a.positionName ?? "—"}</td>
                    <td className="py-2 pr-4">{renderPrimaryCell(a)}</td>
                    <td className="py-2 pr-4">
                      {a.isManager ? <StatusBadge variant="info" label="Менежер" /> : "—"}
                    </td>
                    {canEdit && (
                      <td className="py-2 text-right">
                        <div className="flex justify-end">{renderRemoveBtn(a)}</div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Add dialog */}
      <Dialog.Root open={dialogOpen} onOpenChange={handleDialogClose}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <Dialog.Content
            className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-6 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
            onInteractOutside={(e) => e.preventDefault()}
            onEscapeKeyDown={(e) => e.preventDefault()}
          >
            <Dialog.Close
              disabled={isPending}
              className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"
            >
              <X className="h-4 w-4" />
              <span className="sr-only">Хаах</span>
            </Dialog.Close>

            <Dialog.Title className="text-base font-semibold text-foreground">
              Нэгжид бүртгэх
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted-foreground">
              Хэрэглэгчийг нэгж болон албан тушаалд томилно.
            </Dialog.Description>

            <div className="mt-5 space-y-4">
              {/* Unit select */}
              <div>
                <label htmlFor="assign-unit" className="mb-1.5 block text-sm font-medium text-foreground">
                  Нэгж <span className="text-danger-emphasis">*</span>
                </label>
                {/* U-06: searchable; hierarchy kept as indentation */}
                <UnitCombobox
                  id="assign-unit"
                  block
                  units={flatUnits.map((u) => ({ id: u.id, name: NBSP.repeat(u.depth * 2) + u.name }))}
                  value={selectedUnitId || undefined}
                  onChange={(v) => handleUnitChange(v ?? "")}
                  allLabel="— Нэгж сонгоно уу —"
                />
              </div>

              {/* Position select */}
              <div>
                <label htmlFor="assign-position" className="mb-1.5 block text-sm font-medium text-foreground">
                  Албан тушаал
                </label>
                {!selectedUnitId ? (
                  <select id="assign-position" disabled className={cn(inputClass, "opacity-50")}>
                    <option>— Эхлээд нэгж сонгоно уу —</option>
                  </select>
                ) : unitPositions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Энэ нэгжид хавсаргасан албан тушаал байхгүй байна.
                  </p>
                ) : (
                  <UnitCombobox
                    id="assign-position"
                    block
                    units={unitPositions.map((p) => ({ id: p.id, name: p.name }))}
                    value={selectedPositionId || undefined}
                    onChange={(v) => setSelectedPositionId(v ?? "")}
                    allLabel="— Сонгох (заавал биш) —"
                    searchPlaceholder="Албан тушаал хайх…"
                    emptyText="Албан тушаал олдсонгүй"
                  />
                )}
              </div>

              {/* Flags */}
              <div className="flex gap-6">
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={isPrimary}
                    onChange={(e) => setIsPrimary(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  Үндсэн нэгж
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={isManager}
                    onChange={(e) => setIsManager(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  Менежер
                </label>
              </div>

              {formError && (
                <p className="text-sm text-danger-emphasis">{formError}</p>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={isPending}
                  className="rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                >
                  Цуцлах
                </button>
              </Dialog.Close>
              <button
                type="button"
                onClick={handleAdd}
                disabled={isPending || !selectedUnitId}
                className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Бүртгэх
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Remove confirm */}
      <ConfirmDialog
        open={removeTarget !== null}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title="Томилгоо устгах уу?"
        description="Хэрэглэгчийг энэ нэгжийн бүртгэлээс хасах гэж байна. Энэ үйлдлийг буцааж болохгүй."
        onConfirm={handleRemoveConfirm}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </div>
  );
}
