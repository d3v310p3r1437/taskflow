"use client";

import { useRef, useState } from "react";
import { Loader2, Paperclip, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { uploadViaRoute } from "@/lib/storage/upload-client";
import { MAX_PETITION_FILES } from "@/lib/validators/petitions";

export type PickedFile = { fileUrl: string; fileName: string };

export function FilePicker({ files, onChange, onBusy, disabled }: {
  files: PickedFile[]; onChange: (f: PickedFile[]) => void; onBusy: (busy: boolean) => void; disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const busy = (b: boolean) => { setUploading(b); onBusy(b); };

  async function add(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    busy(true);
    const res = await uploadViaRoute("petitionAttachment", file);
    busy(false);
    if (res.ok) onChange([...files, { fileUrl: res.data.url, fileName: res.data.fileName }]);
    else toast.error(res.error);
  }

  return (
    <div className="space-y-2">
      {files.length > 0 && (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li key={f.fileUrl} className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
              <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{f.fileName}</span>
              <button type="button" aria-label={`${f.fileName}-г хасах`} onClick={() => onChange(files.filter((x) => x !== f))} className="text-muted-foreground hover:text-danger-emphasis">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input ref={input} type="file" className="hidden" onChange={add} aria-label="Хавсралт файл" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.pptx" />
      <Button type="button" variant="outline" disabled={disabled || uploading || files.length >= MAX_PETITION_FILES} onClick={() => input.current?.click()}>
        {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Файл нэмэх ({files.length}/{MAX_PETITION_FILES})
      </Button>
    </div>
  );
}
