/**
 * Full-area status screen for error / not-found boundaries (9.4).
 * Never renders the internal error message (SEC-002) — only Next's opaque digest,
 * so a user can quote it and an admin can find the matching server log line.
 */
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatusScreenProps {
  icon: LucideIcon;
  tone?: "danger" | "muted";
  title: string;
  description: string;
  digest?: string;
  onRetry?: () => void;
  homeHref?: string;
  /** Center in the viewport (no app shell around it) */
  fullScreen?: boolean;
}

export function StatusScreen({
  icon: Icon,
  tone = "muted",
  title,
  description,
  digest,
  onRetry,
  homeHref = "/dashboard",
  fullScreen = false,
}: StatusScreenProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-6 px-4 py-16 text-center",
        fullScreen && "min-h-screen bg-background text-foreground",
      )}
    >
      <div
        className={cn(
          "flex h-16 w-16 items-center justify-center rounded-full",
          tone === "danger" ? "bg-danger-subtle text-danger-emphasis" : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="h-8 w-8" aria-hidden="true" />
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="max-w-md text-sm text-muted-foreground">{description}</p>
        {digest && (
          <p className="text-xs text-muted-foreground">
            Алдааны код: <code className="font-mono">{digest}</code>
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Дахин оролдох
          </button>
        )}
        <Link
          href={homeHref}
          className={cn(
            "rounded-lg px-4 py-2 text-sm font-medium transition-colors",
            onRetry
              ? "border border-border bg-background text-foreground hover:bg-muted"
              : "bg-primary text-primary-foreground hover:bg-primary/90",
          )}
        >
          Нүүр хуудас руу буцах
        </Link>
      </div>
    </div>
  );
}
