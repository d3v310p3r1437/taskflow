"use client";

import { useState } from "react";
import Link from "next/link";
import { LogOut, Search, Smartphone } from "lucide-react";
import { useInstallState } from "@/components/pwa/use-install";
import { ThemeToggle } from "@/components/theme-toggle";
import { useModules, usePermissions } from "@/components/providers/permissions-provider";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { matchesNavSearch } from "@/lib/navigation/mobile";
import { navGroups, settingsItem } from "@/lib/navigation/nav-config";
import { visibleNavItems } from "@/lib/navigation/visible";

interface MobileMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgName: string | null;
  /** Unread / pending count per menu path. */
  badges: Record<string, number>;
  /** On leave, test-taker or locked by a mandatory test: no pages, only the theme and sign-out. */
  restricted: boolean;
  onSignOut: () => void;
}

/** Full-screen menu of the phone layout: everything the sidebar has, searchable. */
export function MobileMenu({ open, onOpenChange, orgName, badges, restricted, onSignOut }: MobileMenuProps) {
  const [query, setQuery] = useState("");
  const perms = usePermissions();
  const modules = useModules();
  const canInstall = useInstallState() !== "none";
  const groups = restricted ? [] : [...navGroups, { label: "БУСАД", items: [settingsItem] }]
    .map((g) => ({ label: g.label ?? "ӨДӨР ТУТАМ", items: visibleNavItems(perms, modules, g.items).filter((i) => matchesNavSearch(i.label, query)) }))
    .filter((g) => g.items.length > 0);
  const change = (next: boolean) => { if (!next) setQuery(""); onOpenChange(next); };

  return (
    <Sheet open={open} onOpenChange={change}>
      <SheetContent side="bottom" showClose={false} data-testid="mobile-menu"
        className="top-0 gap-0 border-t-0 bg-background pt-[env(safe-area-inset-top)] md:hidden">
        <div className="flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-3">
          <div className="min-w-0">
            <SheetTitle className="truncate">{orgName ?? "Цэс"}</SheetTitle>
            <SheetDescription className="sr-only">Системийн бүх хэсэг</SheetDescription>
          </div>
          <button type="button" onClick={() => change(false)} className="min-h-11 rounded-lg px-3 text-sm font-medium text-foreground active:bg-muted">Хаах</button>
        </div>
        <div className="flex-1 space-y-6 overflow-y-auto p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          {!restricted && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              {/* 16px text: iOS zooms the page into smaller inputs */}
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Цэснээс хайх" placeholder="Цэснээс хайх"
                className="h-11 w-full rounded-xl border border-border bg-card pl-10 pr-3 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
            </div>
          )}
          {!restricted && groups.length === 0 && <p role="status" className="text-sm text-muted-foreground">Ийм нэртэй хэсэг олдсонгүй.</p>}
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground">{g.label}</h3>
              <ul className="grid grid-cols-3 gap-2">
                {g.items.map(({ href, label, icon: Icon }) => (
                  <li key={href}>
                    <Link href={href} prefetch={false} onClick={() => change(false)}
                      className="relative flex h-full min-h-20 flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card p-2 text-center text-xs font-medium text-foreground active:bg-muted">
                      <Icon className="h-6 w-6 text-primary" aria-hidden />
                      <span className="max-w-full [overflow-wrap:anywhere]">{label}</span>
                      {(badges[href] ?? 0) > 0 && (
                        <span className="absolute right-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                          {badges[href] > 99 ? "99+" : badges[href]}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {canInstall && !restricted && (
            <Link href="/install" prefetch={false} onClick={() => change(false)} className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium text-foreground active:bg-muted">
              <Smartphone className="h-5 w-5 text-primary" aria-hidden />Утсандаа суулгах
            </Link>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
            <span className="flex items-center gap-3 text-sm text-foreground"><ThemeToggle className="h-11 w-11" />Гэрэл, харанхуй</span>
            <button type="button" onClick={onSignOut} className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-danger-emphasis active:bg-muted">
              <LogOut className="h-5 w-5" aria-hidden />Гарах
            </button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
