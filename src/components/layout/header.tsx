"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationBell } from "@/components/layout/notification-bell";
import { signOut, useSession } from "@/lib/auth/client";
import { LogOut, MessageSquare } from "lucide-react";
import { getUserColor } from "@/lib/utils/unit-colors";
import { useTotalUnread } from "@/components/chat/ChatProvider";

interface HeaderProps {
  photoUrl?: string | null;
}

export function Header({ photoUrl }: HeaderProps) {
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

  const user = session?.user;
  const initials = user?.name
    ? user.name
        .split(" ")
        .map((w) => w[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "?";
  const color = user ? getUserColor(user.id) : null;
  const totalUnread = useTotalUnread();
  const chatBadge = totalUnread > 99 ? "99+" : totalUnread > 0 ? String(totalUnread) : null;

  return (
    <header className="flex h-16 items-center justify-between border-b border-border bg-card px-6">
      <div />
      <div className="flex items-center gap-2">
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
        <NotificationBell />
        <ThemeToggle />

        {user && (
          <>
            <div className="mx-1 h-6 w-px bg-border" />

            {/* User avatar + name → /my-profile */}
            <Link
              href="/my-profile"
              className="flex items-center gap-2.5 rounded-lg px-1 py-0.5 transition-colors hover:bg-muted"
            >
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold shrink-0 overflow-hidden"
                style={
                  !photoUrl && color
                    ? {
                        backgroundColor: color.bg,
                        color: color.text,
                        outline: `2px solid ${color.ring}`,
                        outlineOffset: "1px",
                      }
                    : undefined
                }
              >
                {photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoUrl}
                    alt={user.name ?? ""}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>
              <span className="hidden sm:block text-sm font-medium text-foreground leading-none">
                {user.name}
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
