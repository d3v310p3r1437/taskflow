"use client";

import { useRef, useTransition } from "react";
import { Paperclip, Upload, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { uploadHrFile, deleteHrFile } from "@/server/actions/hr-file-upload";

interface Props {
  value:     string | null | undefined;
  onChange:  (url: string | null) => void;
  folder:    string;
  accept?:   string;
  label?:    string;
  canEdit?:  boolean;
}

function getFilename(url: string): string {
  const parts = url.split("/");
  return parts[parts.length - 1] || "файл";
}

export function FileAttachment({
  value,
  onChange,
  folder,
  accept = "application/pdf,image/jpeg,image/png,image/webp",
  label = "Файл хавсаргах",
  canEdit = true,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Файлын хэмжээ 5MB-аас хэтрэхгүй байх ёстой");
      return;
    }
    const allowed = accept.split(",").map((t) => t.trim());
    if (!allowed.includes(file.type)) {
      toast.error("PDF болон зураг файл (JPG/PNG/WebP) зөвшөөрнө");
      return;
    }

    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.append("file", file);
        const result = await uploadHrFile(fd, folder);
        if (!result.ok) {
          toast.error(result.error);
        } else {
          onChange(result.data.url);
          toast.success("Файл хуулагдлаа");
        }
      } catch {
        toast.error("Файл хуулахад алдаа гарлаа. Дахин оролдоно уу.");
      }
    });
  }

  function handleDelete() {
    if (!value) return;
    startTransition(async () => {
      try {
        const result = await deleteHrFile(value);
        if (!result.ok) {
          toast.error(result.error);
        } else {
          onChange(null);
        }
      } catch {
        toast.error("Файл устгахад алдаа гарлаа. Дахин оролдоно уу.");
      }
    });
  }

  if (value) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2">
        <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <a
          href={value}
          target="_blank"
          rel="noopener noreferrer"
          className="min-w-0 flex-1 truncate text-xs text-primary hover:underline"
        >
          {getFilename(value)}
        </a>
        {canEdit && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={isPending}
            className="ml-1 shrink-0 text-muted-foreground hover:text-danger-emphasis transition-colors disabled:opacity-50"
            title="Файл устгах"
          >
            {isPending
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <Trash2 className="h-3.5 w-3.5" />
            }
          </button>
        )}
      </div>
    );
  }

  if (!canEdit) return null;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={handleFileChange}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isPending}
        className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending
          ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Хуулж байна...</>
          : <><Upload className="h-3.5 w-3.5" />{label}</>
        }
      </button>
    </>
  );
}
