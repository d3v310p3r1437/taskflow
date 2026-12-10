"use client";

import { useRef, useTransition } from "react";
import { Paperclip, Upload, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { deleteAnnouncementFile } from "@/server/actions/announcement-file-upload";
import { uploadViaRoute } from "@/lib/storage/upload-client";

interface Props {
  value:    string | null;
  onChange: (url: string | null) => void;
}

function basename(url: string) {
  return url.split("/").pop() || "файл";
}

export function AnnouncementFileUpload({ value, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    startTransition(async () => {
      // D-18: баримт 20MB хүртэл — stream upload маршрут
      const result = await uploadViaRoute("announcement", file);
      if (!result.ok) { toast.error(result.error); return; }
      onChange(result.data.url);
      toast.success("Файл хуулагдлаа.");
    });
  }

  function handleDelete() {
    if (!value) return;
    startTransition(async () => {
      const result = await deleteAnnouncementFile(value);
      if (!result.ok) { toast.error(result.error); return; }
      onChange(null);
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
          {basename(value)}
        </a>
        <button
          type="button"
          onClick={handleDelete}
          disabled={isPending}
          className="ml-1 shrink-0 text-muted-foreground hover:text-danger-emphasis transition-colors disabled:opacity-50"
          title="Файл хасах"
        >
          {isPending
            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
            : <Trash2 className="h-3.5 w-3.5" />
          }
        </button>
      </div>
    );
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={handleChange}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isPending}
        className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending
          ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Хуулж байна...</>
          : <><Upload className="h-3.5 w-3.5" />Файл хавсаргах</>
        }
      </button>
    </>
  );
}
