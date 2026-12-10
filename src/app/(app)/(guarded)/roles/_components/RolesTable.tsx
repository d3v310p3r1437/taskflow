"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Pencil, Trash2, Shield, ShieldCheck, Copy } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge, ConfirmDialog, EmptyState, DataCardField } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { deleteRole, duplicateRole } from "@/server/actions/roles";

export type RoleRow = {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissionCount: number;
};

interface Props {
  roles: RoleRow[];
}

export function RolesTable({ roles }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const perms = usePermissions();
  const canUpdate = perms.includes("*") || perms.includes("roles:update");
  const canDelete = perms.includes("*") || perms.includes("roles:delete");
  const canCreate = perms.includes("*") || perms.includes("roles:create");

  /** RBAC Г «Дүр хуулах»: copy, then open the copy for editing. */
  function handleDuplicate(id: string) {
    startTransition(async () => {
      const result = await duplicateRole(id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Дүрийн хуулбар үүслээ.");
      // the editor needs roles:update; without it just show the new row
      if (canUpdate) router.push(`/roles/${result.data.id}/edit`);
      else router.refresh();
    });
  }

  function handleDeleteConfirm() {
    if (!deleteTarget) return Promise.resolve();
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deleteRole(deleteTarget);
        if (!result.ok) {
          toast.error(result.error);
          setDeleteTarget(null);
          resolve();
          return;
        }
        setDeleteTarget(null);
        router.refresh();
        resolve();
      });
    });
  }

  // Толгой (нэр + icon), төрлийн badge, үйлдэл — хүснэгт ба картад ижил.
  function renderRoleName(role: RoleRow) {
    return (
      <div className="flex items-center gap-2">
        {role.isSystem
          ? <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
          : <Shield className="h-4 w-4 shrink-0 text-muted-foreground" />
        }
        <span className="font-medium text-foreground">{role.name}</span>
      </div>
    );
  }

  function renderTypeBadge(role: RoleRow) {
    return role.isSystem
      ? <StatusBadge variant="info" label="Системийн" />
      : <StatusBadge variant="neutral" label="Байгууллагын" />;
  }

  function renderRoleActions(role: RoleRow) {
    if (role.isSystem || (!canUpdate && !canDelete && !canCreate)) return null;
    return (
      <>
        {canCreate && (
          <button
            type="button"
            onClick={() => handleDuplicate(role.id)}
            disabled={isPending}
            className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            title="Хуулах"
            aria-label={`«${role.name}» дүрийг хуулах`}
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
        )}
        {canUpdate && (
          <Link
            href={`/roles/${role.id}/edit`}
            className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Засах"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Link>
        )}
        {canDelete && (
          <button
            type="button"
            onClick={() => setDeleteTarget(role.id)}
            disabled={isPending}
            className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-danger-emphasis disabled:opacity-50"
            title="Устгах"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </>
    );
  }

  if (roles.length === 0) {
    return (
      <EmptyState
        icon={Shield}
        title="Дүр байхгүй"
        description="Байгууллагын дүр бүртгэлгүй байна."
      />
    );
  }

  return (
    <>
      {/* Mobile: карт (<md) */}
      <div className="md:hidden divide-y divide-border rounded-lg border border-border">
        {roles.map((role) => {
          const actions = renderRoleActions(role);
          return (
            <div key={role.id} className="p-4">
              {renderRoleName(role)}
              <div className="mt-2 border-t border-border pt-1">
                <DataCardField label="Тайлбар">{role.description || "—"}</DataCardField>
                <DataCardField label="Төрөл">{renderTypeBadge(role)}</DataCardField>
                <DataCardField label="Эрхийн тоо">{role.permissionCount}</DataCardField>
              </div>
              {actions && (
                <div className="mt-2 flex items-center justify-end gap-1 border-t border-border pt-2">
                  {actions}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Хүснэгт (md-с дээш) */}
      <div className="hidden md:block overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted/40">
            <tr className="text-left text-xs text-muted-foreground">
              <th className="px-4 py-3 font-medium">Нэр</th>
              <th className="px-4 py-3 font-medium">Тайлбар</th>
              <th className="px-4 py-3 font-medium">Төрөл</th>
              <th className="px-4 py-3 font-medium">Эрхийн тоо</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {roles.map((role) => (
              <tr key={role.id} className="bg-card transition-colors hover:bg-muted/30">
                <td className="px-4 py-3">{renderRoleName(role)}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  {role.description || "—"}
                </td>
                <td className="px-4 py-3">{renderTypeBadge(role)}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  {role.permissionCount}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    {renderRoleActions(role)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Дүр устгах уу?"
        description="Энэ дүрийг устгавал дүрт хамаарах бүх хэрэглэгчээс дүр цуцлагдана. Энэ үйлдлийг буцааж болохгүй."
        onConfirm={handleDeleteConfirm}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </>
  );
}
