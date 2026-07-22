"use client";

import Link from "next/link";
import { Heart, Target, ShieldCheck, Sparkles, Award } from "lucide-react";
import { usePermissions } from "@/components/providers/permissions-provider";
import { cn } from "@/lib/utils";

const SETTINGS_CARDS = [
  {
    href:          "/settings/values",
    label:         "Үнэт зүйлс",
    description:   "Байгууллагын үнэт зүйлсийн жагсаалт болон тэдгээрийн дараалал, идэвхтэй байдлыг удирдах.",
    icon:          Heart,
    permission:    "values:manage" as string,
    anyPermission: null as string[] | null,
  },
  {
    href:          "/vision",
    label:         "Алсын харааны тохиргоо",
    description:   "Байгууллагын алсын харааны болон эрхэм зорилгын мэдэгдлийг тохируулах.",
    icon:          Target,
    permission:    "organizations:update" as string,
    anyPermission: null as string[] | null,
  },
  {
    href:          "/settings/competencies",
    label:         "Ур чадвар",
    description:   "360° санал өгөхөд ашиглах ур чадваруудын жагсаалт, дараалал, идэвхтэй байдлыг удирдах.",
    icon:          Sparkles,
    permission:    "review:manage" as string,
    anyPermission: null as string[] | null,
  },
  {
    href:          "/settings/badges",
    label:         "Цол",
    description:   "Ажилтны амжилтын цол, түвшний нэр, өнгө, босгыг тохируулах болон гараар олгох.",
    icon:          Award,
    permission:    "badge:manage" as string,
    anyPermission: null as string[] | null,
  },
  {
    href:          "/safety-briefings",
    label:         "ХАБЭА заавар",
    description:   "Нэгж бүрийн хөдөлмөрийн аюулгүй байдал, эрүүл ахуйн зааврыг тохируулах.",
    icon:          ShieldCheck,
    permission:    null as string | null,
    anyPermission: ["safety:manage", "safety:manage:unit"] as string[],
  },
];

export default function SettingsPage() {
  const perms = usePermissions();

  const canSee = (card: (typeof SETTINGS_CARDS)[number]) => {
    if (perms.includes("*")) return true;
    if (card.anyPermission) return card.anyPermission.some((p) => perms.includes(p));
    if (card.permission) return perms.includes(card.permission);
    return true;
  };

  const visibleCards = SETTINGS_CARDS.filter(canSee);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Тохиргоо</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Системийн тохиргоо болон брэндийн удирдлага
        </p>
      </div>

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
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary group-hover:bg-primary/20 transition-colors">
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
