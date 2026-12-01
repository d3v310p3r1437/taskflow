"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePermissions } from "@/components/providers/permissions-provider";
import { matchesPath } from "@/lib/navigation/active";
import { cn } from "@/lib/utils";
import { visibleSettingsItems } from "./settings-items";

/** PC-05: settings sub-menu on every /settings/* page (hidden on the /settings overview). */
export function SettingsNav() {
  const pathname = usePathname();
  const items = visibleSettingsItems(usePermissions());
  if (pathname === "/settings" || items.length < 2) return null;

  return (
    <nav aria-label="Тохиргооны цэс" className="-mx-1 overflow-x-auto lg:mx-0 lg:overflow-visible">
      <ul className="flex gap-1 px-1 lg:flex-col lg:px-0">
        {items.map((item) => {
          const active = matchesPath(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-primary/10 font-semibold text-foreground" // 9.2: brand text fails on its own tint
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
