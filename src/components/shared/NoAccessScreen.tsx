"use client";

import { useRouter } from "next/navigation";
import { ShieldAlert, LogOut } from "lucide-react";
import { signOut } from "@/lib/auth/client";
import { ThemeToggle } from "@/components/theme-toggle";

// Эрхгүй хэрэглэгчид харуулах бүтэн дэлгэцийн ганц мессеж.
// (app)/layout-ийн төв цэгээс sidebar/header/children-ийн оронд render хийгдэнэ.
export function NoAccessScreen() {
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
    <div className="relative flex h-screen flex-col items-center justify-center gap-6 bg-background px-6 text-center">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-warning/10">
        <ShieldAlert className="h-8 w-8 text-warning" />
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Дүр эрх оноогоогүй байна
        </h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          Танд одоогоор ямар ч дүр эрх оноогоогүй байна. Системийн администратортай
          холбогдоно уу.
        </p>
      </div>

      <button
        onClick={handleSignOut}
        className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
      >
        <LogOut className="h-4 w-4" />
        Гарах
      </button>
    </div>
  );
}
