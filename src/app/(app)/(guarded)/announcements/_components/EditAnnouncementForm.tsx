"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateAnnouncement } from "@/server/actions/announcements";
import {
  ANNOUNCEMENT_PRIORITY,
  ANNOUNCEMENT_PRIORITY_LABELS,
  type AnnouncementAudience,
} from "@/db/schema/announcements";
import { AudienceSelector } from "./AudienceSelector";
import { AnnouncementFileUpload } from "./AnnouncementFileUpload";
import { ubDateOf } from "@/lib/utils/tz";
import type { OrgUnitOption, UserOption, AnnouncementDetail } from "@/server/actions/announcements";
import { FieldShell } from "@/components/shared/form/FormField";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { updateAnnouncementSchema } from "@/lib/validators/announcements";

interface Props {
  announcement: AnnouncementDetail;
  units: OrgUnitOption[];
  users: UserOption[];
  allowAll?: boolean;
}

export function EditAnnouncementForm({ announcement, units, users, allowAll = true }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [title, setTitle]               = useState(announcement.title);
  const [content, setContent]           = useState(announcement.content);
  const [audienceType, setAudienceType] = useState<AnnouncementAudience>(
    announcement.audienceType as AnnouncementAudience,
  );
  const [targetIds, setTargetIds]       = useState<string[]>(announcement.targetIds);
  const [includeSubunits, setIncludeSubunits] = useState(announcement.includeSubunits);
  const [priority, setPriority]         = useState(announcement.priority);
  const [isPinned, setIsPinned]         = useState(announcement.isPinned);
  const [expiresAt, setExpiresAt]       = useState(
    announcement.expiresAt
      ? ubDateOf(announcement.expiresAt)
      : "",
  );
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(announcement.attachmentUrl);
  const [errors, setErrors]             = useState<Record<string, string>>({});

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});

    // RM-18: same schema as the server action — inline errors without a round trip.
    const clientErrors = checkFields(updateAnnouncementSchema, {
      title, content, audienceType, targetIds,
      includeSubunits: audienceType === "units" && includeSubunits,
      priority, isPinned, expiresAt: expiresAt || null,
    });
    if (clientErrors) { setErrors(clientErrors); showClientErrors(clientErrors, e.currentTarget); return; }

    const fd = new FormData();
    fd.append("title", title);
    fd.append("content", content);
    fd.append("audienceType", audienceType);
    fd.append("targetIds", JSON.stringify(targetIds));
    fd.append("includeSubunits", String(audienceType === "units" && includeSubunits));
    fd.append("priority", priority);
    fd.append("isPinned", String(isPinned));
    fd.append("expiresAt", expiresAt || "");
    if (attachmentUrl) fd.append("attachmentUrl", attachmentUrl);

    startTransition(async () => {
      const result = await updateAnnouncement(announcement.id, fd);
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success("Зарлал хадгалагдлаа.");
      router.push(`/announcements/${announcement.id}`);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Title */}
      <FieldShell id="title" label="Гарчиг" required error={errors.title}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Зарлалын гарчиг"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </FieldShell>

      {/* Content */}
      <FieldShell id="content" label="Агуулга" required error={errors.content}>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={6}
          placeholder="Зарлалын агуулга..."
          className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </FieldShell>

      {/* Audience */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">Хүлээн авагч</label>
        <AudienceSelector
          audienceType={audienceType}
          targetIds={targetIds}
          units={units}
          users={users}
          onAudienceChange={setAudienceType}
          onTargetIdsChange={setTargetIds}
          audienceError={errors.audienceType}
          targetError={errors.targetIds}
          includeSubunits={includeSubunits}
          onIncludeSubunitsChange={setIncludeSubunits}
          allowAll={allowAll}
        />
      </div>

      {/* Priority + pinned row */}
      <div className="flex flex-wrap gap-4">
        <div className="flex-1 min-w-40 space-y-1.5">
          <label className="text-sm font-medium text-foreground">Ач холбогдол</label>
          <select
            aria-label="Ач холбогдол"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {ANNOUNCEMENT_PRIORITY.map((p) => (
              <option key={p} value={p}>{ANNOUNCEMENT_PRIORITY_LABELS[p]}</option>
            ))}
          </select>
        </div>

        <div className="flex items-end space-y-1.5">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground pb-2">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="h-4 w-4 rounded border-input accent-primary"
            />
            Дээр тогтоох (Pin)
          </label>
        </div>
      </div>

      {/* Expires at */}
      <FieldShell id="expiresAt" label="Дуусах огноо (заавал биш)" error={errors.expiresAt}>
        <input
          type="date"
          value={expiresAt}
          onChange={(e) => setExpiresAt(e.target.value)}
          className="rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </FieldShell>

      {/* Attachment */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">Хавсралт файл (заавал биш)</label>
        <AnnouncementFileUpload value={attachmentUrl} onChange={setAttachmentUrl} />
      </div>

      {/* Submit */}
      <div className="flex gap-3 pt-2">
        <button
          type="button"
          onClick={() => router.back()}
          disabled={isPending}
          className="rounded-md border border-border px-4 py-2 text-sm text-muted-foreground hover:bg-muted disabled:opacity-50"
        >
          Буцах
        </button>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {isPending ? "Хадгалж байна..." : "Хадгалах"}
        </button>
      </div>
    </form>
  );
}
