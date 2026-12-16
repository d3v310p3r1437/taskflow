import { PageHeader, StatusBadge } from "@/components/shared";
import { guard, requirePermission } from "@/lib/rbac";
import { getMyOrgModules } from "@/server/actions/organization-modules";
import { MODULE_GROUP_LABELS, MODULE_GROUP_ORDER } from "@/lib/modules/groups";
import { formatDateTime } from "@/lib/utils";

/** RM-23: read-only list of the organization's modules (only a super-admin switches them). */
export default async function SettingsModulesPage() {
  await guard(requirePermission("organizations:update"));
  const modules = await guard(getMyOrgModules());

  return (
    <div>
      <PageHeader
        title="Модулиуд"
        description="Байгууллагад идэвхтэй модулиуд. Модулийг зөвхөн системийн супер админ асааж/унтраана."
      />
      <div className="space-y-6">
        {MODULE_GROUP_ORDER.map((group) => {
          const rows = modules.filter((x) => x.group === group);
          if (rows.length === 0) return null;
          return (
            <section key={group} className="rounded-xl border border-border bg-card">
              <h2 className="border-b border-border px-5 py-3 text-sm font-semibold text-foreground">
                {MODULE_GROUP_LABELS[group]}
              </h2>
              <ul className="divide-y divide-border">
                {rows.map((row) => (
                  <li key={row.key} className="flex items-center justify-between gap-4 px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{row.label}</p>
                      {row.updatedAt && (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Сүүлд өөрчилсөн: {formatDateTime(row.updatedAt)}
                        </p>
                      )}
                    </div>
                    <StatusBadge variant={row.enabled ? "success" : "neutral"} label={row.enabled ? "Асаалттай" : "Унтраалттай"} dot />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
