"use client";

import Link from "next/link";
import { PageHeader } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { cn } from "@/lib/utils";
import { visibleSettingsItems } from "./_components/settings-items";

export default function SettingsPage() {
  const visibleCards = visibleSettingsItems(usePermissions());

  return (
    <div className="space-y-6">
      <PageHeader title="Тохиргоо" description="Байгууллагын тохиргоонууд" />

      {visibleCards.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">Тохиргоонд хандах эрх байхгүй байна.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className={cn(
                  "group flex flex-col gap-3 rounded-xl border border-border bg-card p-5",
                  "hover:border-primary/30 hover:bg-primary/5 transition-colors"
                )}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-foreground group-hover:bg-primary/20 transition-colors">
                    <Icon className="h-5 w-5" />
                  </div>
                  <p className="font-semibold text-sm text-foreground leading-tight">{card.label}</p>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{card.description}</p>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
