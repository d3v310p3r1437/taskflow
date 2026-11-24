import { AlertTriangle } from "lucide-react";
import { PERMISSION_BY_KEY, PERMISSION_MODULES } from "@/lib/rbac/catalog";

/**
 * RBAC Г «Хэрэглэгчийн нийт эрх»: every permission the user holds through any role, grouped by module,
 * with the roles it comes from. Read-only; edit the roles above to change it.
 */
export function EffectivePermissionsSection({ permissions }: { permissions: { key: string; roles: string[] }[] }) {
  const byModule = new Map<string, { key: string; roles: string[] }[]>();
  for (const p of permissions) {
    const mod = PERMISSION_BY_KEY.get(p.key)?.module ?? "system";
    byModule.set(mod, [...(byModule.get(mod) ?? []), p]);
  }
  const order = Object.keys(PERMISSION_MODULES);
  const modules = [...byModule.entries()].sort(([a], [b]) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));

  return (
    <section aria-labelledby="effective-perms" className="rounded-lg border border-border bg-card p-6">
      <h2 id="effective-perms" className="text-base font-semibold text-foreground">Нийт эрх</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Бүх дүрээс нийлсэн {permissions.length} эрх. Өөрчлөх бол дээрх дүрүүдийг засна.
      </p>
      {permissions.length === 0 ? (
        <p className="text-sm text-muted-foreground">Эрх алга.</p>
      ) : (
        <div className="space-y-4">
          {modules.map(([mod, list]) => (
            <div key={mod}>
              <h3 className="mb-1.5 text-sm font-semibold text-foreground">{PERMISSION_MODULES[mod] ?? "Бусад"}</h3>
              <ul className="divide-y divide-border rounded-lg border border-border">
                {list.map((p) => {
                  const def = PERMISSION_BY_KEY.get(p.key);
                  return (
                    <li key={p.key} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                      <span className="text-foreground">{def?.label ?? p.key}</span>
                      <code className="text-[11px] text-muted-foreground">{p.key}</code>
                      {def?.dangerous && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2 py-0.5 text-[11px] font-medium text-warning-emphasis">
                          <AlertTriangle className="h-3 w-3" aria-hidden />
                          Эмзэг
                        </span>
                      )}
                      <span className="ml-auto flex flex-wrap gap-1">
                        {p.roles.map((r) => (
                          <span key={r} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{r}</span>
                        ))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
