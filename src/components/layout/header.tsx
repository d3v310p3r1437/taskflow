"use client";

import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationBell } from "@/components/layout/notification-bell";
import { signOut, useSession } from "@/lib/auth/client";
import { LogOut } from "lucide-react";
import { getUserColor } from "@/lib/utils/unit-colors";

export function Header() {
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

  return (
    <header className="flex h-16 items-center justify-between border-b border-border bg-card px-6">
      <div />
      <div className="flex items-center gap-2">
        <NotificationBell />
        <ThemeToggle />

        {user && (
          <>
            <div className="mx-1 h-6 w-px bg-border" />

            {/* User avatar + name */}
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold shrink-0"
                style={
                  color
                    ? {
                        backgroundColor: color.bg,
                        color: color.text,
                        outline: `2px solid ${color.ring}`,
                        outlineOffset: "1px",
                      }
                    : undefined
                }
              >
                {initials}
              </div>
              <span className="hidden sm:block text-sm font-medium text-foreground leading-none">
                {user.name}
              </span>
            </div>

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
