"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Lock, Search, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePermissions } from "@/components/providers/permissions-provider";
import { cn } from "@/lib/utils";
import {
  applyScope, groupPermissions, permissionMeta, requiredKeys, scopeOf,
  type PermissionRef, type PermissionRow, type ScopeChoice,
} from "@/lib/rbac/permission-groups";
import { editorCanGrant } from "@/lib/rbac/catalog";
import { getPermissionHolders, setRolePermissions, type PermissionHolders } from "@/server/actions/roles";

interface Props {
  roleId: string;
  allPermissions: PermissionRef[];
  currentPermissionIds: string[];
  readOnly?: boolean;
}

/**
 * Role editor (RBAC_PROPOSAL Г): permissions grouped by module with Mongolian labels, «Бүх байгууллага /
 * Өөрийн нэгж» as one choice, implied keys locked on, dangerous/platform flags, «Хэнд?» lookup.
 * The UI mirrors the server ceiling (AUTH-004) — setRolePermissions still enforces it.
 */
export function PermissionsSection({ roleId, allPermissions, currentPermissionIds, readOnly = false }: Props) {
  const router = useRouter();
  const editorPerms = usePermissions();
  const editorIsSuper = editorPerms.includes("*");
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [holders, setHolders] = useState<HoldersState | null>(null);

  function openHolders(perm: PermissionRef) {
    setHolders({ perm });
    startTransition(async () => {
      const res = await getPermissionHolders(roleId, perm.key);
      setHolders((cur) => (cur?.perm.key !== perm.key ? cur : res.ok ? { perm, data: res.data } : { perm, error: res.error }));
    });
  }

  const keyById = useMemo(() => new Map(allPermissions.map((p) => [p.id, p.key])), [allPermissions]);
  const idByKey = useMemo(() => new Map(allPermissions.map((p) => [p.key, p.id])), [allPermissions]);
  const available = useMemo(() => new Set(allPermissions.map((p) => p.key)), [allPermissions]);
  const groups = useMemo(() => groupPermissions(allPermissions), [allPermissions]);
  const initial = useMemo(
    () => new Set(currentPermissionIds.map((id) => keyById.get(id)).filter((k): k is string => !!k)),
    [currentPermissionIds, keyById],
  );

  const [selected, setSelected] = useState<Set<string>>(initial);
  const forced = requiredKeys(selected, available);
  const effective = new Set([...selected, ...forced]);
  const dirty = effective.size !== initial.size || [...effective].some((k) => !initial.has(k));

  /** May the editor turn this key on? (removing is always allowed) */
  const editorKeys = useMemo(() => new Set(editorPerms), [editorPerms]);
  /** Same rule as the server ceiling (AUTH-004 + D-34: org-wide `x` lets you grant `x:unit`). */
  const grantable = (key: string) => editorIsSuper || editorCanGrant(key, editorKeys);

  const matches = (p: PermissionRef | null) => {
    if (!p) return false;
    const q = query.trim().toLowerCase();
    return !q || p.key.toLowerCase().includes(q) || permissionMeta(p.key).label.toLowerCase().includes(q);
  };
  const rowMatches = (r: PermissionRow) => (r.kind === "single" ? matches(r.perm) : matches(r.org) || matches(r.unit));

  function toggle(key: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function handleSave() {
    startTransition(async () => {
      const ids = [...effective].map((k) => idByKey.get(k)).filter((id): id is string => !!id);
      const result = await setRolePermissions(roleId, ids);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Эрхүүд хадгалагдлаа.");
      router.refresh();
    });
  }

  return (
    <div className="rounded-lg border border-border bg-card p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Эрхүүд</h2>
          <p className="text-sm text-muted-foreground">
            Нийт {effective.size} эрх сонгогдсон. «Засах» эрх сонгоход «харах» эрх автоматаар нэмэгдэнэ.
          </p>
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={handleSave}
            disabled={isPending || !dirty}
            aria-label="Эрхүүдийг хадгалах"
            className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
            Хадгалах
          </button>
        )}
      </div>

      <label className="mb-5 flex items-center gap-2 rounded-lg border border-input bg-background px-3 py-2">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="sr-only">Эрх хайх</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Эрх хайх (нэр эсвэл түлхүүр)..."
          className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </label>

      <div className="space-y-6">
        {groups.map((g) => {
          const rows = g.rows.filter(rowMatches);
          if (rows.length === 0) return null;
          const keysIn = g.rows.flatMap((r) => (r.kind === "single" ? [r.perm.key] : [r.org?.key, r.unit.key].filter((k): k is string => !!k)));
          const count = keysIn.filter((k) => effective.has(k)).length;
          return (
            <section key={g.module} aria-labelledby={`perm-group-${g.module}`}>
              <h3 id={`perm-group-${g.module}`} className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
                {g.label}
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{count}/{keysIn.length}</span>
              </h3>
              <ul className="divide-y divide-border rounded-lg border border-border">
                {rows.map((row) => (
                  <li key={row.kind === "single" ? row.perm.key : row.unit.key} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                    {row.kind === "single" ? (
                      <SingleRow
                        perm={row.perm}
                        checked={effective.has(row.perm.key)}
                        forced={forced.has(row.perm.key)}
                        disabled={readOnly || forced.has(row.perm.key) || (!effective.has(row.perm.key) && !grantable(row.perm.key))}
                        lockedByCeiling={!readOnly && !effective.has(row.perm.key) && !grantable(row.perm.key)}
                        onChange={(on) => toggle(row.perm.key, on)}
                      />
                    ) : (
                      <ScopedRow
                        row={row}
                        value={scopeOf(row, effective)}
                        readOnly={readOnly}
                        forced={(row.org && forced.has(row.org.key)) || forced.has(row.unit.key)}
                        grantable={grantable}
                        onChange={(choice) => setSelected((prev) => applyScope(row, choice, prev))}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => openHolders(row.kind === "single" ? row.perm : (row.org ?? row.unit))}
                      className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                      title="Энэ эрх хэнд байгаа вэ?"
                    >
                      <Users className="h-3.5 w-3.5" aria-hidden />
                      Хэнд?
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <HoldersDialog state={holders} onClose={() => setHolders(null)} />
    </div>
  );
}

function Flags({ permKey, forced, lockedByCeiling }: { permKey: string; forced?: boolean; lockedByCeiling?: boolean }) {
  const meta = permissionMeta(permKey);
  return (
    <>
      {meta.dangerous && (
        <span className="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2 py-0.5 text-[11px] font-medium text-warning-emphasis">
          <AlertTriangle className="h-3 w-3" aria-hidden />
          Эмзэг
        </span>
      )}
      {meta.platform && (
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Платформ</span>
      )}
      {forced && (
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <Lock className="h-3 w-3" aria-hidden />
          Шаардлагатай
        </span>
      )}
      {lockedByCeiling && (
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground" title="Танд байхгүй эрхийг олгох боломжгүй">
          <Lock className="h-3 w-3" aria-hidden />
          Танд байхгүй
        </span>
      )}
    </>
  );
}

function SingleRow(props: {
  perm: PermissionRef;
  checked: boolean;
  forced: boolean;
  disabled: boolean;
  lockedByCeiling: boolean;
  onChange: (on: boolean) => void;
}) {
  const { perm, checked, forced, disabled, lockedByCeiling, onChange } = props;
  return (
    <label className={cn("flex min-w-0 flex-1 items-start gap-2 text-sm", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-primary disabled:opacity-60"
      />
      <span className="min-w-0">
        <span className="text-foreground">{permissionMeta(perm.key).label}</span>
        <span className="ml-2 inline-flex flex-wrap items-center gap-1.5 align-middle">
          <code className="text-[11px] text-muted-foreground">{perm.key}</code>
          <Flags permKey={perm.key} forced={forced} lockedByCeiling={lockedByCeiling} />
        </span>
      </span>
    </label>
  );
}

const SCOPE_LABELS: Record<ScopeChoice, string> = { none: "Үгүй", unit: "Өөрийн нэгж", org: "Бүх байгууллага" };

function ScopedRow(props: {
  row: Extract<PermissionRow, { kind: "scoped" }>;
  value: ScopeChoice;
  readOnly: boolean;
  forced: boolean;
  grantable: (key: string) => boolean;
  onChange: (choice: ScopeChoice) => void;
}) {
  const { row, value, readOnly, forced, grantable, onChange } = props;
  const base = row.org ?? row.unit;
  const label = permissionMeta(base.key).label.replace(/\s+—\s+зөвхөн өөрийн нэгж.*$/i, "");
  const choices: ScopeChoice[] = row.org ? ["none", "unit", "org"] : ["none", "unit"];
  const keyFor = (c: ScopeChoice) => (c === "org" ? row.org?.key : c === "unit" ? row.unit.key : undefined);

  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3 text-sm">
      <span className="min-w-0">
        <span className="text-foreground">{label}</span>
        <span className="ml-2 inline-flex flex-wrap items-center gap-1.5 align-middle">
          <code className="text-[11px] text-muted-foreground">{base.key}</code>
          <Flags permKey={base.key} forced={forced} />
        </span>
      </span>
      <div role="radiogroup" aria-label={`${label} — хүрээ`} className="inline-flex rounded-lg border border-border p-0.5">
        {choices.map((c) => {
          const k = keyFor(c);
          const disabled = readOnly || forced || (c !== value && !!k && !grantable(k));
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={value === c}
              disabled={disabled}
              onClick={() => onChange(c)}
              title={disabled && k && !grantable(k) ? "Танд байхгүй эрхийг олгох боломжгүй" : undefined}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                value === c ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {SCOPE_LABELS[c]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type HoldersState = { perm: PermissionRef; data?: PermissionHolders; error?: string };

function HoldersDialog({ state, onClose }: { state: HoldersState | null; onClose: () => void }) {
  const perm = state?.perm ?? null;
  return (
    <Dialog open={!!perm} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Энэ эрх хэнд байгаа вэ?</DialogTitle>
          <DialogDescription>{perm ? `${permissionMeta(perm.key).label} (${perm.key})` : ""}</DialogDescription>
        </DialogHeader>
        {!state?.data && !state?.error && <p className="text-sm text-muted-foreground">Уншиж байна...</p>}
        {state?.error && <p className="text-sm text-danger-emphasis">{state.error}</p>}
        {state?.data && (
          <div className="space-y-4 text-sm">
            <div>
              <p className="mb-1 font-medium text-foreground">Дүрүүд ({state.data.roles.length})</p>
              {state.data.roles.length === 0 ? (
                <p className="text-muted-foreground">Энэ эрхтэй дүр алга.</p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {state.data.roles.map((r) => (
                    <li key={r.id} className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-foreground">{r.name}</li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="mb-1 font-medium text-foreground">Хэрэглэгчид ({state.data.users.length})</p>
              {state.data.users.length === 0 ? (
                <p className="text-muted-foreground">Энэ эрхтэй хэрэглэгч алга.</p>
              ) : (
                <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                  {state.data.users.map((u) => (
                    <li key={u.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                      <span className="text-foreground">{u.name}</span>
                      <span className="text-xs text-muted-foreground">{u.viaRoles.join(", ")}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
