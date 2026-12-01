"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { markAllAsRead } from "@/server/actions/notifications";
import { toast } from "sonner";

export function MarkAllReadButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      const result = await markAllAsRead();
      if (!result.ok) { toast.error(result.error); return; }
      router.refresh();
    });
  }

  return (
    <button
      onClick={handleClick}
      disabled={pending}
      className="flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
    >
      <CheckCheck className="h-4 w-4" />
      {pending ? "Уншиж байна..." : "Бүгдийг уншсан болгох"}
    </button>
  );
}
