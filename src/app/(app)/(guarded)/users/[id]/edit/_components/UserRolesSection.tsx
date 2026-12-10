"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Plus, Trash2, X, Loader2, ShieldCheck, Shield } from "lucide-react";
import { StatusBadge, ConfirmDialog, EmptyState, inputClass, DataCardField } from "@/components/shared";
import { assignRoleToUser, removeRoleFromUser } from "@/server/actions/roles";

export type UserRoleRow = {
  id: string;
  roleId: string;
  name: string;
  isSystem: boolean;
  description: string | null;
};

type RoleOption = {
  id: string;
  name: string;
  isSystem: boolean;
  description: string | null;
};

interface Props {
  userId: string;
  initialUserRoles: UserRoleRow[];
  availableRoles: RoleOption[];
}

export function UserRolesSection({ userId, initialUserRoles, availableRoles }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<string | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [formError, setFormError] = useState("");

  // Roles not yet assigned to this user
  const assignedRoleIds = new Set(initialUserRoles.map((r) => r.roleId));
  const unassignedRoles = availableRoles.filter((r) => !assignedRoleIds.has(r.id));

  function resetForm() {
    setSelectedRoleId("");
    setFormError("");
  }

  function handleDialogClose(open: boolean) {
    if (!open) resetForm();
    setDialogOpen(open);
  }

  function handleAssign() {
    if (!selectedRoleId) {
      setFormError("Дүр сонгоно уу.");
      return;
    }
    setFormError("");
    startTransition(async () => {
      const result = await assignRoleToUser(userId, selectedRoleId);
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
        const result = await removeRoleFromUser(removeTarget, userId);
        if (!result.ok) setFormError(result.error);
        else router.refresh();
        setRemoveTarget(null);
        resolve();
      });
    });
  }

  // Дүрийн нэр (icon), төрлийн badge, цуцлах товч — хүснэгт ба картад ижил.
  function renderRoleName(ur: UserRoleRow) {
    return (
      <div className="flex items-center gap-2">
        {ur.isSystem
          ? <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
          : <Shield className="h-4 w-4 shrink-0 text-muted-foreground" />
        }
        <span className="font-medium text-foreground">{ur.name}</span>
      </div>
    );
  }

  function renderTypeBadge(ur: UserRoleRow) {
    return ur.isSystem
      ? <StatusBadge variant="info" label="Системийн" />
      : <StatusBadge variant="neutral" label="Байгууллагын" />;
  }

  function renderRemoveBtn(ur: UserRoleRow) {
    return (
      <button
        type="button"
        onClick={() => setRemoveTarget(ur.id)}
        disabled={isPending}
        className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-danger-emphasis disabled:opacity-50 transition-colors"
        title="Дүр цуцлах"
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
          <h2 className="text-base font-semibold text-foreground">Дүрүүд</h2>
          <p className="text-sm text-muted-foreground">
            Хэрэглэгчид оноогдсон дүр болон эрхүүд
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDialogOpen(true)}
          disabled={isPending || unassignedRoles.length === 0}
          className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus className="h-4 w-4" />
          Дүр оноох
        </button>
      </div>

      {formError && (
        <p className="mb-3 rounded-md bg-destructive/10 px-4 py-2 text-sm text-danger-emphasis">
          {formError}
        </p>
      )}

      {/* Table */}
      {initialUserRoles.length === 0 ? (
        <EmptyState
          icon={Shield}
          title="Дүр оноогдоогүй"
          description="Хэрэглэгчид ямар ч дүр оноогдоогүй байна."
        />
      ) : (
        <>
          {/* Mobile: карт (<md) */}
          <div className="md:hidden divide-y divide-border rounded-lg border border-border">
            {initialUserRoles.map((ur) => (
              <div key={ur.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  {renderRoleName(ur)}
                  {renderRemoveBtn(ur)}
                </div>
                <div className="mt-2 border-t border-border pt-1">
                  <DataCardField label="Тайлбар">{ur.description ?? "—"}</DataCardField>
                  <DataCardField label="Төрөл">{renderTypeBadge(ur)}</DataCardField>
                </div>
              </div>
            ))}
          </div>

          {/* Хүснэгт (md-с дээш) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="pb-2 pr-4 font-medium">Дүрийн нэр</th>
                  <th className="pb-2 pr-4 font-medium">Тайлбар</th>
                  <th className="pb-2 pr-4 font-medium">Төрөл</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody>
                {initialUserRoles.map((ur) => (
                  <tr key={ur.id} className="border-b border-border/50 last:border-0">
                    <td className="py-2 pr-4">{renderRoleName(ur)}</td>
                    <td className="py-2 pr-4 text-muted-foreground">
                      {ur.description ?? "—"}
                    </td>
                    <td className="py-2 pr-4">{renderTypeBadge(ur)}</td>
                    <td className="py-2 text-right">
                      <div className="flex justify-end">{renderRemoveBtn(ur)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Assign dialog */}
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
              Дүр оноох
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted-foreground">
              Хэрэглэгчид дүр онооно. Дүр нь байгууллагын хэмжээнд үйлчилнэ.
            </Dialog.Description>

            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Дүр <span className="text-danger-emphasis">*</span>
                </label>
                <select
                  value={selectedRoleId}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">— Дүр сонгоно уу —</option>
                  {unassignedRoles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}{r.isSystem ? " (системийн)" : ""}
                    </option>
                  ))}
                </select>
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
                onClick={handleAssign}
                disabled={isPending || !selectedRoleId}
                className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Оноох
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <ConfirmDialog
        open={removeTarget !== null}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title="Дүр цуцлах уу?"
        description="Хэрэглэгчийн дүрийг цуцлах гэж байна. Дүрт хамаарах эрхүүд устгагдана."
        onConfirm={handleRemoveConfirm}
        variant="destructive"
        confirmLabel="Цуцлах"
      />
    </div>
  );
}
