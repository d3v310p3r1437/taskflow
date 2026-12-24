/**
 * Usage:
 *   <FormActions
 *     onCancel={() => router.back()}
 *     isLoading={isPending}
 *     submitLabel="Хадгалах"
 *   />
 */
"use client";

import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

interface FormActionsProps {
  onCancel?: () => void;
  cancelLabel?: string;
  submitLabel?: string;
  isLoading?: boolean;
  submitVariant?: "default" | "destructive";
  className?: string;
}

export function FormActions({
  onCancel,
  cancelLabel = "Цуцлах",
  submitLabel = "Хадгалах",
  isLoading = false,
  submitVariant = "default",
  className,
}: FormActionsProps) {
  return (
    <div className={cn("flex items-center justify-end gap-3 border-t border-border pt-4 max-md:[&>button]:min-h-11", className)}>
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          disabled={isLoading}
          className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
        >
          {cancelLabel}
        </button>
      )}
      <button
        type="submit"
        disabled={isLoading}
        className={cn(
          "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          submitVariant === "destructive"
            ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
            : "bg-primary text-primary-foreground hover:bg-primary/90"
        )}
      >
        {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {submitLabel}
      </button>
    </div>
  );
}
