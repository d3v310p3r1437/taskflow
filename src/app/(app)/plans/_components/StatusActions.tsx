"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { XCircle, PlayCircle, RefreshCw } from "lucide-react";
import { ConfirmDialog } from "@/components/shared";
import { changePlanStatus } from "@/server/actions/plans";
import { usePermissions } from "@/components/providers/permissions-provider";

interface StatusActionsProps {
  planId: string;
  currentStatus: "draft" | "active" | "closed";
}

type Transition = {
  next: "active" | "closed";
  label: string;
  confirmLabel: string;
  description: string;
  icon: React.ElementType;
  variant: "default" | "destructive" | "warning";
  requiredPerm: string;
};

const TRANSITIONS: Record<string, Transition> = {
  draft: {
    next:         "active",
    label:        "Идэвхжүүлэх",
    confirmLabel: "Идэвхжүүлэх",
    description:  "Идэвхжүүлсний дараа төлөвлөгөөнд зорилт нэмж, хэрэгжилтийг хянах боломжтой болно.",
    icon:         PlayCircle,
    variant:      "default",
    requiredPerm: "plans:status",
  },
  active: {
    next:         "closed",
    label:        "Хаах",
    confirmLabel: "Хаах",
    description:  "Хаасны дараа төлөвлөгөөг засах боломжгүй болно. Архивт хадгалагдах болно.",
    icon:         XCircle,
    variant:      "destructive",
    requiredPerm: "plans:status",
  },
  closed: {
    next:         "active",
    label:        "Дахин нээх",
    confirmLabel: "Дахин нээх",
    description:  "Энэ төлөвлөгөөг дахин идэвхжүүлэх үү? Хаасны дараах өөрчлөлтүүд хадгалагдана. Үйлдэл аудит бүртгэлд тэмдэглэгдэнэ.",
    icon:         RefreshCw,
    variant:      "warning",
    requiredPerm: "plans:reopen",
  },
};

const BUTTON_CLASS: Record<Transition["variant"], string> = {
  default:     "inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50",
  destructive: "inline-flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50",
  warning:     "inline-flex items-center gap-2 rounded-md border border-[hsl(38_95%_50%/0.4)] bg-[hsl(38_95%_92%)] px-4 py-2 text-sm font-medium text-[hsl(32_95%_35%)] transition-colors hover:bg-[hsl(38_95%_85%)] dark:bg-[hsl(38_40%_18%)] dark:text-[hsl(38_80%_60%)] dark:border-[hsl(38_60%_40%/0.4)] dark:hover:bg-[hsl(38_40%_22%)] disabled:opacity-50",
};

export function StatusActions({ planId, currentStatus }: StatusActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const perms = usePermissions();
  const hasPerm = (key: string) => perms.includes("*") || perms.includes(key);

  const transition = TRANSITIONS[currentStatus];
  if (!transition || !hasPerm(transition.requiredPerm)) return null;

  const Icon = transition.icon;

  function handleConfirm() {
    setError(null);
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await changePlanStatus(planId, transition.next);
        if (!result.ok) {
          setError(result.error);
          resolve();
          return;
        }
        setOpen(false);
        router.refresh();
        resolve();
      });
    });
  }

  return (
    <>
      <button
        onClick={() => { setError(null); setOpen(true); }}
        disabled={isPending}
        className={BUTTON_CLASS[transition.variant]}
      >
        <Icon className="h-4 w-4" />
        {transition.label}
      </button>

      <ConfirmDialog
        open={open}
        onOpenChange={(o) => { if (!o) { setOpen(false); setError(null); } }}
        title={`Төлөвлөгөөг ${transition.label.toLowerCase()}?`}
        description={error ?? transition.description}
        onConfirm={handleConfirm}
        variant={transition.variant === "destructive" ? "destructive" : "default"}
        confirmLabel={transition.confirmLabel}
      />
    </>
  );
}
