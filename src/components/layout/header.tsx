"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationBell } from "@/components/layout/notification-bell";
import { signOut, useSession } from "@/lib/auth/client";
import { LogOut, MessageSquare, Menu } from "lucide-react";
import { UserAvatar } from "@/components/shared";
import { useTotalUnread } from "@/components/chat/ChatProvider";
import { useModuleEnabled } from "@/components/providers/permissions-provider";

interface HeaderProps {
  photoUrl?:  string | null;
  userId?:    string | null;
  userName?:  string | null;
  tierColor?: string | null; // featured цолны tier өнгө (аватар хүрээ)
  tierIcon?:  string | null;
  /** md:-с доош харагдах hamburger товч дарахад mobile drawer нээнэ. */
  onMenuClick?: () => void;
}

export function Header({ photoUrl, userId, userName, tierColor, tierIcon, onMenuClick }: HeaderProps) {
  const { data: session } = useSession();
  const router = useRouter();

  async function handleSignOut() {
    await signOut({
      fetchOptions: {
        onSuccess: () => {
          router.push("/login");
          router.refresh();
        },
      },
    });
  }

  // Server props-ыг эрхэмлэнэ (найдвартай), эс бөгөөс client session (shell layout).
  const id   = userId   ?? session?.user?.id   ?? null;
  const name = userName ?? session?.user?.name ?? null;
  const totalUnread = useTotalUnread();
  const chatOn = useModuleEnabled("chat"); // RM-23
  const chatBadge = totalUnread > 99 ? "99+" : totalUnread > 0 ? String(totalUnread) : null;

  return (
    <header className="flex h-16 items-center justify-between border-b border-border bg-card px-4 sm:px-6">
      <button
        onClick={onMenuClick}
        className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
        aria-label="Цэс нээх"
        title="Цэс"
      >
        <Menu className="h-5 w-5" />
      </button>
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        {chatOn && (
          <Link
            href="/chat"
            className="relative flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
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
        <ThemeToggle />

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
              onClick={handleSignOut}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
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
