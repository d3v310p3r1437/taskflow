import Link from "next/link";
import { cn } from "@/lib/utils";
import { tabHref, type TabDef } from "@/lib/navigation/tabs";

/**
 * Server-rendered tab bar: each tab is a link to `?tab=key`, so deep links, Back and notification links
 * work and only the active tab's data is fetched on the server (PHASE6 6.0 / NV-08).
 */
export function TabNav<K extends string>({ tabs, active, pathname, label, keep }: {
  tabs: readonly TabDef<K>[];
  active: K;
  pathname: string;
  label?: string;
  /** Query params carried across tabs (e.g. a super-admin's `org`). */
  keep?: Record<string, string | undefined>;
}) {
  const kept = Object.fromEntries(Object.entries(keep ?? {}).filter((e): e is [string, string] => !!e[1]));
  const visible = tabs.filter((t) => t.visible !== false);
  if (visible.length < 2) return null;
  // Phones never scroll the tab bar sideways (9b smoke): up to 4 tabs share the width equally and a
  // long label wraps to two lines; more tabs wrap onto a second row. Desktop (sm+) stays one row.
  const equal = visible.length <= 4;
  return (
    <nav aria-label={label ?? "Хэсгүүд"} className="-mx-1">
      <ul className="flex flex-wrap gap-x-1 border-b border-border px-1 sm:flex-nowrap">
        {visible.map((t) => {
          const isActive = t.key === active;
          return (
            <li key={t.key} className={cn(equal && "min-w-0 flex-1 sm:flex-none")}>
              <Link
                href={tabHref(pathname, t.key, kept)}
                scroll={false}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-full items-center border-b-2 px-3 py-2 text-sm font-medium transition-colors sm:whitespace-nowrap",
                  equal && "w-full justify-center text-center leading-tight sm:w-auto",
                  isActive
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                )}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
