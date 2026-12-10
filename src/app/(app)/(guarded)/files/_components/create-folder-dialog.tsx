"use client";

import { useState, useTransition } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X, Loader2, FolderPlus } from "lucide-react";
import { toast } from "sonner";
import { createFolder } from "@/server/actions/file-repository";
import { FieldShell } from "@/components/shared/form/FormField";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { createFolderSchema } from "@/lib/validators/files";

interface CreateFolderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parentId?: string;
}

export function CreateFolderDialog({ open, onOpenChange, parentId }: CreateFolderDialogProps) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleClose(v: boolean) {
    if (!isPending) {
      setName("");
      setError(null);
      onOpenChange(v);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // RM-18: same schema as the server action (createFolder).
    const values = { name: name.trim(), parentId: parentId ?? null };
    const clientErrors = checkFields(createFolderSchema, values);
    if (clientErrors) { setError(Object.values(clientErrors)[0]); showClientErrors(clientErrors, e.currentTarget); return; }
    setError(null);
    startTransition(async () => {
      const result = await createFolder(values);
      if (result.ok) {
        toast.success("Хавтас амжилттай үүслээ.");
        handleClose(false);
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close
            disabled={isPending}
            className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"
          >
            <X className="h-4 w-4" />
          </Dialog.Close>

          <div className="flex items-center gap-2 mb-4">
            <FolderPlus className="h-5 w-5 text-primary" />
            <Dialog.Title className="text-base font-semibold">Хавтас үүсгэх</Dialog.Title>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <FieldShell id="name" label="Хавтасын нэр" error={error ?? undefined}>
              <input
                autoFocus
                value={name}
                onChange={(e) => { setName(e.target.value); setError(null); }}
                placeholder="Жишээ: 2024 оны тайлан"
                disabled={isPending}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
              />
            </FieldShell>

            <div className="flex justify-end gap-2 pt-1">
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={isPending}
                  className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
                >
                  Цуцлах
                </button>
              </Dialog.Close>
              <button
                type="submit"
                disabled={isPending || !name.trim()}
                className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Үүсгэх
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
