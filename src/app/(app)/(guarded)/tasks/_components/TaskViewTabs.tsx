import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type TaskViewTab = {
  key: string;
  label: string;
  href: string;
  count?: number;
  /** Badge color when the tab is not selected. */
  tone?: "muted" | "warning" | "danger";
  icon?: ReactNode;
};

const TONE: Record<NonNullable<TaskViewTab["tone"]>, string> = {
  muted:   "bg-muted text-muted-foreground",
  warning: "bg-warning-subtle text-warning-emphasis",
  danger:  "bg-destructive/10 text-danger-emphasis",
};

/** RM-17: the inner status tabs of a /tasks list — links (URL state), counts from SQL. */
export function TaskViewTabs({ tabs, active, label }: { tabs: TaskViewTab[]; active: string; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-1 border-b border-border">
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            scroll={false}
            prefetch={false}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px sm:px-4",
              isActive
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.icon}
            {tab.label}
            {tab.count !== undefined && tab.count > 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-xs font-semibold leading-none",
                  isActive ? "bg-primary/10 text-foreground" : TONE[tab.tone ?? "muted"],
                )}
              >
                {tab.count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
