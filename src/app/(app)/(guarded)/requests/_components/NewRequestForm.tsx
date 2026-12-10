"use client";

import { useState, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import { Send, Paperclip, X, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { RichTextEditor } from "@/components/shared/RichTextEditor";
import { createRequest } from "@/server/actions/service-requests";
import { uploadServiceRequestImage } from "@/server/actions/service-request-file-upload";
import { uploadViaRoute } from "@/lib/storage/upload-client";
import type { OrgUserOption } from "@/server/actions/service-requests";
import { AssigneeSelector } from "./AssigneeSelector";
import { FieldShell } from "@/components/shared/form/FormField";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { createRequestSchema } from "@/lib/validators/service-requests";

interface Attachment {
  fileUrl:  string;
  fileName: string;
  fileType: string;
  fileSize: string;
}

function formatBytes(bytes: string): string {
  const n = parseInt(bytes, 10);
  if (isNaN(n)) return bytes;
  if (n < 1024)         return `${n} B`;
  if (n < 1024 * 1024)  return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

interface Props {
  orgUsers: OrgUserOption[];
}

export function NewRequestForm({ orgUsers }: Props) {
  const router  = useRouter();
  const [pending, startTransition] = useTransition();

  const [title,       setTitle]       = useState("");
  const [body,        setBody]        = useState("");
  const [assigneeId,  setAssigneeId]  = useState("");
  const [priority,    setPriority]    = useState<"urgent" | "normal" | "low">("normal");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading,   setUploading]   = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploading(true);
    try {
      // D-18: 20MB хүртэл — stream upload маршрут
      const result = await uploadViaRoute("serviceRequestAttachment", file);
      if (!result.ok) {
        toast.error(result.error);
      } else {
        const { url, fileName, mimeType, fileSize } = result.data;
        setAttachments((prev) => [...prev, { fileUrl: url, fileName, fileType: mimeType, fileSize: String(fileSize) }]);
        toast.success("Файл хуулагдлаа.");
      }
    } catch {
      toast.error("Файл хуулахад алдаа гарлаа.");
    } finally {
      setUploading(false);
    }
  }

  function removeAttachment(index: number) {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    setFieldErrors({});

    // RM-18: same schema as the server action — inline errors without a round trip.
    const values = { title, body, assigneeId, priority, attachments };
    const clientErrors = checkFields(createRequestSchema, values);
    if (clientErrors) { setFieldErrors(clientErrors); showClientErrors(clientErrors, e.currentTarget); return; }

    startTransition(async () => {
      const result = await createRequest(values);
      if (!result.ok) {
        setServerError(result.error);
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        return;
      }
      toast.success("Хүсэлт амжилттай илгээгдлээ.");
      router.push(`/requests/${result.data.id}`);
    });
  }

  const inputClass = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50";

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Title */}
      <FieldShell id="title" label="Гарчиг" required error={fieldErrors.title}>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Хүсэлтийн гарчиг..."
          className={inputClass}
          disabled={pending}
        />
      </FieldShell>

      {/* Assignee */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">
          Хүлээн авагч <span className="text-danger-emphasis">*</span>
        </label>
        <AssigneeSelector
          users={orgUsers}
          value={assigneeId}
          onChange={setAssigneeId}
          disabled={pending}
        />
        {fieldErrors.assigneeId && <p className="text-xs text-danger-emphasis">{fieldErrors.assigneeId}</p>}
      </div>

      {/* Priority */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">
          Ач холбогдол <span className="text-danger-emphasis">*</span>
        </label>
        <div className="flex gap-2">
          {(["urgent", "normal", "low"] as const).map((p) => {
            const labels = { urgent: "Яаралтай", normal: "Энгийн", low: "Бага" };
            const colors = {
              urgent: priority === "urgent" ? "bg-danger text-danger-foreground border-danger"    : "border-border text-muted-foreground hover:border-danger hover:text-danger",
              normal: priority === "normal" ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary",
              low:    priority === "low"    ? "bg-info text-info-foreground border-info"     : "border-border text-muted-foreground hover:border-info hover:text-info",
            };
            return (
              <button
                key={p}
                type="button"
                onClick={() => setPriority(p)}
                disabled={pending}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${colors[p]}`}
              >
                {labels[p]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">
          Агуулга <span className="text-danger-emphasis">*</span>
        </label>
        <RichTextEditor
          value={body}
          onChange={setBody}
          disabled={pending}
          minHeight={260}
          placeholder="Хүсэлтийн дэлгэрэнгүй агуулгыг бичнэ үү..."
          uploadImageFn={uploadServiceRequestImage}
        />
        {fieldErrors.body && <p className="text-xs text-danger-emphasis">{fieldErrors.body}</p>}
      </div>

      {/* Attachments */}
      <div className="space-y-2">
        <label className="text-sm font-medium text-foreground">Хавсралт файл</label>

        {attachments.length > 0 && (
          <ul className="space-y-1.5">
            {attachments.map((a, i) => (
              <li key={i} className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="flex-1 min-w-0 text-xs truncate">{a.fileName}</span>
                <span className="text-xs text-muted-foreground shrink-0">{formatBytes(a.fileSize)}</span>
                <button
                  type="button"
                  onClick={() => removeAttachment(i)}
                  disabled={pending}
                  className="shrink-0 text-muted-foreground hover:text-danger-emphasis transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={handleFileSelect}
          accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.pptx"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={pending || uploading}
          className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
        >
          {uploading
            ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Хуулж байна...</>
            : <><Upload className="h-3.5 w-3.5" />Файл нэмэх</>
          }
        </button>
        <p className="text-xs text-muted-foreground">PDF, зураг, Word, Excel, PowerPoint — тус бүр 20MB хүртэл</p>
      </div>

      {serverError && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">{serverError}</p>
      )}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={() => router.back()}
          disabled={pending}
          className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50"
        >
          Буцах
        </button>
        <button
          type="submit"
          disabled={pending || uploading}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          {pending ? "Илгээж байна..." : "Илгээх"}
        </button>
      </div>
    </form>
  );
}
