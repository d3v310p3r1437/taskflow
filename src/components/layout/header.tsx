"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationBell } from "@/components/layout/notification-bell";
import { useSession } from "@/lib/auth/client";
import { ChevronLeft, LogOut, MessageSquare } from "lucide-react";
import { UserAvatar } from "@/components/shared";
import { useTotalUnread } from "@/components/chat/ChatProvider";
import { useModuleEnabled } from "@/components/providers/permissions-provider";
import { mobileBackHref } from "@/lib/navigation/mobile";

interface HeaderProps {
  photoUrl?:  string | null;
  userId?:    string | null;
  userName?:  string | null;
  tierColor?: string | null; // featured цолны tier өнгө (аватар хүрээ)
  tierIcon?:  string | null;
  /** Phone layout: shown on pages without a back button. */
  orgName?:   string | null;
  onSignOut:  () => void;
}

export function Header({ photoUrl, userId, userName, tierColor, tierIcon, orgName, onSignOut }: HeaderProps) {
  const { data: session } = useSession();
  const backHref = mobileBackHref(usePathname());

  // Server props-ыг эрхэмлэнэ (найдвартай), эс бөгөөс client session (shell layout).
  const id   = userId   ?? session?.user?.id   ?? null;
  const name = userName ?? session?.user?.name ?? null;
  const totalUnread = useTotalUnread();
  const chatOn = useModuleEnabled("chat"); // RM-23
  const chatBadge = totalUnread > 99 ? "99+" : totalUnread > 0 ? String(totalUnread) : null;

  return (
    <header className="flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-2 pt-[env(safe-area-inset-top)] md:h-16 md:px-6 md:pt-0">
      {backHref ? (
        <Link href={backHref} prefetch={false} className="flex h-11 items-center gap-1 rounded-lg pl-1 pr-3 text-sm font-medium text-foreground active:bg-muted md:hidden">
          <ChevronLeft className="h-6 w-6" aria-hidden />Буцах
        </Link>
      ) : (
        <p className="min-w-0 truncate pl-2 text-sm font-semibold text-foreground md:hidden">{orgName ?? "TaskFlow"}</p>
      )}
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        {chatOn && (
          <Link
            href="/chat"
            className="relative hidden h-9 w-9 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:flex"
            aria-label="Чат"
            title="Чат"
          >
            <MessageSquare className="h-4 w-4" />
            {chatBadge && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-destructive text-[9px] font-bold text-destructive-foreground px-0.5">
                {chatBadge}
              </span>
            )}
          </Link>
        )}
        <NotificationBell />
        {/* Phones: the theme and sign-out live in the menu, away from a stray tap */}
        <div className="hidden md:block"><ThemeToggle /></div>

        {id && (
          <>
            <div className="mx-1 h-6 w-px bg-border" />

            {/* User avatar + name → /my-profile */}
            <Link
              href="/my-profile"
              className="flex items-center gap-2.5 rounded-lg px-1 py-0.5 transition-colors hover:bg-muted"
            >
              <UserAvatar
                src={photoUrl}
                name={name ?? "?"}
                colorSeed={id}
                size="sm"
                ringColor={tierColor}
                tierIcon={tierIcon}
              />
              <span className="hidden sm:block text-sm font-medium text-foreground leading-none">
                {name}
              </span>
            </Link>

            <button
              onClick={onSignOut}
              className="hidden h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:flex"
              aria-label="Гарах"
              title="Гарах"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
