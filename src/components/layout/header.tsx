"use client";

import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationBell } from "@/components/layout/notification-bell";
import { signOut, useSession } from "@/lib/auth/client";
import { LogOut, User } from "lucide-react";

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

  return (
    <header className="flex h-16 items-center justify-between border-b border-border bg-card px-6">
      <div />
      <div className="flex items-center gap-3">
        <NotificationBell />
        <ThemeToggle />
        {session?.user && (
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-foreground">{session.user.name}</span>
            </div>
            <button
              onClick={handleSignOut}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Гарах"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
