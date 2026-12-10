"use client";

import { useState, useTransition, useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X, Loader2, Upload, FileUp } from "lucide-react";
import { toast } from "sonner";
import { registerRepositoryFile } from "@/server/actions/file-repository";
import { uploadViaRoute } from "@/lib/storage/upload-client";

const MAX_MB = 50;
const MAX_BYTES = MAX_MB * 1024 * 1024;

interface UploadFileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId: string;
}

export function UploadFileDialog({ open, onOpenChange, folderId }: UploadFileDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  function handleClose(v: boolean) {
    if (!isPending) {
      setFile(null);
      setError(null);
      onOpenChange(v);
    }
  }

  function pickFile(f: File) {
    if (f.size > MAX_BYTES) {
      setError(`Файлын хэмжээ ${MAX_MB}MB-аас хэтрэхгүй байх ёстой.`);
      setFile(null);
      return;
    }
    setError(null);
    setFile(f);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) pickFile(dropped);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) { setError("Файл сонгоно уу."); return; }
    startTransition(async () => {
      // D-18: 6MB-аас том файл — stream upload маршрут, дараа нь хавтаст бүртгэнэ
      const uploaded = await uploadViaRoute("repository", file);
      if (!uploaded.ok) { setError(uploaded.error); return; }
      const result = await registerRepositoryFile({ folderId, fileUrl: uploaded.data.url, fileName: file.name });
      if (result.ok) {
        toast.success("Файл амжилттай хуулагдлаа.");
        handleClose(false);
      } else {
        setError(result.error);
      }
    });
  }

  function formatSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close disabled={isPending} className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 disabled:pointer-events-none">
            <X className="h-4 w-4" />
          </Dialog.Close>

          <div className="flex items-center gap-2 mb-4">
            <Upload className="h-5 w-5 text-primary" />
            <Dialog.Title className="text-base font-semibold">Файл хуулах</Dialog.Title>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Drop zone */}
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => inputRef.current?.click()}
              className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed py-8 cursor-pointer transition-colors ${
                isDragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/50"
              }`}
            >
              <FileUp className="h-8 w-8 text-muted-foreground" />
              {file ? (
                <div className="text-center">
                  <p className="text-sm font-medium text-foreground truncate max-w-xs">{file.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{formatSize(file.size)}</p>
                </div>
              ) : (
                <div className="text-center">
                  <p className="text-sm font-medium text-foreground">Файл чирж оруулах эсвэл дарах</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Бүх төрлийн файл · Дээд хэмжээ {MAX_MB}MB</p>
                </div>
              )}
              <input
                ref={inputRef}
                type="file"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) pickFile(f); }}
              />
            </div>

            {error && <p className="text-xs text-danger-emphasis">{error}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <Dialog.Close asChild>
                <button type="button" disabled={isPending} className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50">
                  Цуцлах
                </button>
              </Dialog.Close>
              <button
                type="submit"
                disabled={isPending || !file}
                className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Хуулах
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
