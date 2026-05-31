"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Pencil, Trash2, Shield, ShieldCheck } from "lucide-react";
import { StatusBadge, ConfirmDialog, EmptyState } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { deleteRole } from "@/server/actions/roles";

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
  const [error, setError] = useState("");

  const perms = usePermissions();
  const canUpdate = perms.includes("*") || perms.includes("roles:update");
  const canDelete = perms.includes("*") || perms.includes("roles:delete");

  function handleDeleteConfirm() {
    if (!deleteTarget) return Promise.resolve();
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deleteRole(deleteTarget);
        if (!result.ok) setError(result.error);
        else {
          setError("");
          router.refresh();
        }
        setDeleteTarget(null);
        resolve();
      });
    });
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
      {error && (
        <p className="mb-3 rounded-md bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="overflow-x-auto rounded-lg border border-border">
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
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    {role.isSystem
                      ? <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
                      : <Shield className="h-4 w-4 shrink-0 text-muted-foreground" />
                    }
                    <span className="font-medium text-foreground">{role.name}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {role.description || "—"}
                </td>
                <td className="px-4 py-3">
                  {role.isSystem
                    ? <StatusBadge variant="info" label="Системийн" />
                    : <StatusBadge variant="neutral" label="Байгууллагын" />
                  }
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {role.permissionCount}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    {!role.isSystem && canUpdate && (
                      <Link
                        href={`/roles/${role.id}/edit`}
                        className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="Засах"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Link>
                    )}
                    {!role.isSystem && canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(role.id)}
                        disabled={isPending}
                        className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                        title="Устгах"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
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
