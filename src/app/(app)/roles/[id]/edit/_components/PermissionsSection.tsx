"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck, Lock } from "lucide-react";
import { setRolePermissions } from "@/server/actions/roles";

type PermissionItem = {
  id: string;
  key: string;
  description: string | null;
};

interface Props {
  roleId: string;
  allPermissions: PermissionItem[];
  currentPermissionIds: string[];
  readOnly?: boolean;
}

const GROUP_LABELS: Record<string, string> = {
  organizations: "Байгууллага",
  units:         "Нэгжийн бүтэц",
  "unit-types":  "Нэгжийн төрөл",
  users:         "Хэрэглэгчид",
  roles:         "Дүрүүд",
  plans:         "Төлөвлөгөө",
  "plan-items":  "Зорилтууд",
  tasks:         "Даалгавар",
  fulfillments:  "Биелэлт",
};

function groupPermissions(perms: PermissionItem[]) {
  const groups = new Map<string, PermissionItem[]>();
  for (const perm of perms) {
    const prefix = perm.key.split(":")[0] ?? perm.key;
    if (!groups.has(prefix)) groups.set(prefix, []);
    groups.get(prefix)!.push(perm);
  }
  return groups;
}

/**
 * For each resource group that has a :list permission, if any non-:list
 * permission in that group is selected, force :list to be checked and locked.
 */
function enforceListDeps(
  selected: Set<string>,
  allPermissions: PermissionItem[]
): { enforcedSelected: Set<string>; forcedListIds: Set<string> } {
  const groups = groupPermissions(allPermissions);
  const forcedListIds = new Set<string>();
  const enforcedSelected = new Set(selected);

  for (const [prefix, perms] of groups) {
    const listPerm = perms.find((p) => p.key === `${prefix}:list`);
    if (!listPerm) continue;
    const hasNonListSelected = perms
      .filter((p) => p.key !== `${prefix}:list`)
      .some((p) => selected.has(p.id));
    if (hasNonListSelected) {
      enforcedSelected.add(listPerm.id);
      forcedListIds.add(listPerm.id);
    }
  }

  return { enforcedSelected, forcedListIds };
}

export function PermissionsSection({
  roleId,
  allPermissions,
  currentPermissionIds,
  readOnly = false,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(
    new Set(currentPermissionIds)
  );
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const groups = groupPermissions(allPermissions);
  const { enforcedSelected, forcedListIds } = enforceListDeps(selected, allPermissions);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSaved(false);
  }

  function toggleGroup(perms: PermissionItem[], checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const p of perms) {
        if (checked) next.add(p.id);
        else next.delete(p.id);
      }
      return next;
    });
    setSaved(false);
  }

  function handleSave() {
    setError("");
    setSaved(false);
    startTransition(async () => {
      const result = await setRolePermissions(roleId, Array.from(enforcedSelected));
      if (!result.ok) {
        setError(result.error);
      } else {
        setSaved(true);
        router.refresh();
      }
    });
  }

  return (
    <div className="rounded-lg border border-border bg-card p-6">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">Эрхүүд</h2>
          <p className="text-sm text-muted-foreground">
            Энэ дүрт хамаарах эрхүүдийг тохируулна
          </p>
        </div>
        {!readOnly && (
          <div className="flex items-center gap-3">
            {saved && (
              <span className="flex items-center gap-1 text-sm text-green-600 dark:text-green-400">
                <ShieldCheck className="h-4 w-4" />
                Хадгалагдлаа
              </span>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={isPending}
              className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Хадгалах
            </button>
          </div>
        )}
      </div>

      {error && (
        <p className="mb-4 rounded-md bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="space-y-6">
        {[...groups.entries()].map(([prefix, perms]) => {
          const label = GROUP_LABELS[prefix] ?? prefix;
          const allChecked = perms.every((p) => enforcedSelected.has(p.id));
          const someChecked = perms.some((p) => enforcedSelected.has(p.id));

          return (
            <div key={prefix}>
              <label className="mb-2 flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                <input
                  type="checkbox"
                  checked={allChecked}
                  disabled={readOnly}
                  ref={(el) => {
                    if (el) el.indeterminate = !allChecked && someChecked;
                  }}
                  onChange={(e) => !readOnly && toggleGroup(perms, e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary disabled:opacity-60"
                />
                {label}
              </label>

              <div className="ml-6 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {perms.map((perm) => {
                  const isForced = forcedListIds.has(perm.id);
                  const isDisabled = readOnly || isForced;
                  return (
                    <label
                      key={perm.id}
                      className={`flex items-start gap-2 rounded-md p-2 text-sm hover:bg-muted/50 ${isDisabled ? "cursor-not-allowed" : "cursor-pointer"}`}
                    >
                      <input
                        type="checkbox"
                        checked={enforcedSelected.has(perm.id)}
                        disabled={isDisabled}
                        onChange={() => !isDisabled && toggle(perm.id)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-primary disabled:opacity-60"
                      />
                      <span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {perm.key}
                        </span>
                        {perm.description && (
                          <span className="ml-2 text-foreground">{perm.description}</span>
                        )}
                        {isForced && (
                          <span className="ml-2 inline-flex items-center gap-0.5 text-xs text-muted-foreground">
                            <Lock className="h-3 w-3" />
                            Шаардлагатай
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
