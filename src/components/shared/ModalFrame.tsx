/**
 * Standard modal shell (D-48): Radix Dialog underneath — Escape, focus trap,
 * focus return, aria-modal and an accessible name come for free.
 *
 * Usage:
 *   <ModalFrame open={open} onClose={handleClose} title="Хурал засах" busy={isPending}>
 *     <form className="p-6 space-y-4">…</form>
 *   </ModalFrame>
 *
 * `busy` blocks Escape / backdrop / close button while a mutation runs.
 */
"use client";

import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { keepDialogOnPopupEscape } from "@/components/ui/dialog";

const SIZE = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-xl",
  "2xl": "max-w-2xl",
} as const;

export interface ModalFrameProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Icon shown before the title */
  icon?: ReactNode;
  /** Extra classes for the title row (e.g. `text-danger-emphasis`) */
  titleClassName?: string;
  /** Visible description under the title; announced by screen readers */
  description?: ReactNode;
  size?: keyof typeof SIZE;
  busy?: boolean;
  /** Hide the header border/padding — body handles its own layout */
  bare?: boolean;
  className?: string;
  children: ReactNode;
}

export function ModalFrame({
  open,
  onClose,
  title,
  icon,
  titleClassName,
  description,
  size = "md",
  busy = false,
  bare = false,
  className,
  children,
}: ModalFrameProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          onEscapeKeyDown={keepDialogOnPopupEscape}
          onOpenAutoFocus={(e) => {
            // Start on the first control of the body, not the header close button (first in DOM).
            const root = e.currentTarget as HTMLElement | null;
            const first = Array.from(
              root?.querySelectorAll<HTMLElement>(
                "input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href]",
              ) ?? [],
            ).find((el) => !el.hasAttribute("data-modal-close") && el.offsetParent !== null);
            if (first) { e.preventDefault(); first.focus(); }
          }}
          className={cn(
            "fixed inset-x-4 top-1/2 z-50 mx-auto max-h-[90vh] -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-card text-card-foreground shadow-xl focus:outline-none",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
            SIZE[size],
            className,
          )}
        >
          <div className={cn("flex items-start justify-between gap-3", !bare && "border-b border-border px-6 py-4", bare && "px-6 pt-5")}>
            <div className="min-w-0">
              <Dialog.Title className={cn("flex items-center gap-2 text-base font-semibold text-foreground", titleClassName)}>
                {icon}
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close
              disabled={busy}
              aria-label="Цонхыг хаах"
              data-modal-close
              className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
