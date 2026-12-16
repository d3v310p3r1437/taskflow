"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared";
import { Switch } from "@/components/ui/switch";
import { formatDateTime } from "@/lib/utils";
import { MODULE_GROUP_LABELS, MODULE_GROUP_ORDER, moduleWarnings } from "@/lib/modules/groups";
import type { ModuleKey } from "@/lib/modules/registry";
import { getModuleOpenItems, setOrganizationModule, type OrganizationModuleView } from "@/server/actions/organization-modules";

interface Props {
  organizationId: string;
  initial: OrganizationModuleView[];
}

export function ModulesClient({ organizationId, initial }: Props) {
  const router = useRouter();
  const [modules, setModules] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [busyKey, setBusyKey] = useState<ModuleKey | null>(null);
  const [offTarget, setOffTarget] = useState<{ view: OrganizationModuleView; description: string } | null>(null);

  const enabledSet = new Set(modules.filter((x) => x.enabled).map((x) => x.key));
  const warnings = moduleWarnings(enabledSet);

  async function apply(view: OrganizationModuleView, enabled: boolean) {
    const res = await setOrganizationModule({ organizationId, moduleKey: view.key, enabled });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setModules((prev) => prev.map((x) => (x.key === view.key ? { ...x, enabled, updatedAt: new Date().toISOString() } : x)));
    toast.success(enabled ? `«${view.label}» модуль асаагдлаа.` : `«${view.label}» модуль унтраагдлаа.`);
    router.refresh();
  }

  function onToggle(view: OrganizationModuleView, next: boolean) {
    if (next) {
      setBusyKey(view.key);
      startTransition(async () => {
        await apply(view, true);
        setBusyKey(null);
      });
      return;
    }
    // Switch-off: show what freezes first.
    setBusyKey(view.key);
    startTransition(async () => {
      let lines = "";
      try {
        const items = await getModuleOpenItems({ id: organizationId, moduleKey: view.key });
        lines = items.map((i) => `Нээлттэй ${i.count} ${i.label} хөлдөнө; дахин асаахад үргэлжилнэ.`).join(" ");
      } catch {
        lines = "";
      }
      setBusyKey(null);
      setOffTarget({
        view,
        description:
          `«${view.label}» модуль хэрэглэгчдээс нуугдана, хандалт хаагдана. Өгөгдөл устахгүй, дахин асаахад бүх зүйл хэвээр байна. ${lines}`.trim(),
      });
    });
  }

  return (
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
              {rows.map((row) => {
                const warning = row.enabled ? warnings.get(row.key) : undefined;
                return (
                  <li key={row.key} className="flex items-start justify-between gap-4 px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{row.label}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {row.updatedAt ? `Сүүлд өөрчилсөн: ${formatDateTime(row.updatedAt)}` : "Өөрчлөгдөөгүй (анхдагч: асаалттай)"}
                      </p>
                      {warning && <p className="mt-1 text-xs text-warning-emphasis">{warning}</p>}
                    </div>
                    <Switch
                      aria-label={`${row.label} модуль`}
                      checked={row.enabled}
                      disabled={pending || busyKey === row.key}
                      onCheckedChange={(v) => onToggle(row, v)}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <p className="text-xs text-muted-foreground">
        Анхаар: зөвхөн унтраалттай модулийн эрхүүдээс бүрдсэн өөрийн дүртэй хэрэглэгч бүх хандалтаа алдаж
        «Дүр эрх оноогоогүй байна» дэлгэц харна. Үндсэн эрх (жишээ нь <code>employee:read-own</code>) нэмж өгснөөр үүнээс сэргийлнэ.
      </p>

      <ConfirmDialog
        open={!!offTarget}
        onOpenChange={(open) => !open && setOffTarget(null)}
        title={offTarget ? `«${offTarget.view.label}» модулийг унтраах уу?` : ""}
        description={offTarget?.description}
        variant="destructive"
        confirmLabel="Унтраах"
        onConfirm={async () => {
          if (offTarget) await apply(offTarget.view, false);
        }}
      />
    </div>
  );
}
