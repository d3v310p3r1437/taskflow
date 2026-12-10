"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { RichTextEditor } from "@/components/shared/RichTextEditor";
import { LetterRecipientSelector } from "./LetterRecipientSelector";
import { sendLetter } from "@/server/actions/letters";
import { uploadLetterImage } from "@/server/actions/letter-image-upload";
import type { OrgUserOption, OrgUnitOption, PositionOption } from "@/server/actions/letters";
import type { LetterSelectorType } from "@/lib/validators/letters";
import { FieldShell } from "@/components/shared/form/FormField";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { sendLetterSchema } from "@/lib/validators/letters";

interface Props {
  orgUsers:     OrgUserOption[];
  orgPositions: PositionOption[];
  orgUnitsData: OrgUnitOption[];
}

export function NewLetterForm({ orgUsers, orgPositions, orgUnitsData }: Props) {
  const router     = useRouter();
  const [pending, startTransition] = useTransition();

  const [subject,    setSubject]    = useState("");
  const [body,       setBody]       = useState("");
  const [targetType, setTargetType] = useState<LetterSelectorType>("users");
  const [targetIds,  setTargetIds]  = useState<string[]>([]);
  const [error,      setError]      = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    // RM-18: same schema as the server action — inline errors without a round trip.
    const values = { subject, body, targetType, targetIds };
    const clientErrors = checkFields(sendLetterSchema, values);
    if (clientErrors) { setFieldErrors(clientErrors); showClientErrors(clientErrors, e.currentTarget); return; }

    startTransition(async () => {
      const result = await sendLetter(values);
      if (!result.ok) {
        setError(result.error);
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        return;
      }
      router.push(`/letters/${result.data.id}`);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Subject */}
      <FieldShell id="subject" label="Гарчиг" required error={fieldErrors.subject}>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Захидлын гарчиг..."
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          disabled={pending}
        />
      </FieldShell>

      {/* Recipients */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">
          Хүлээн авагч <span className="text-danger-emphasis">*</span>
        </label>
        <LetterRecipientSelector
          targetType={targetType}
          targetIds={targetIds}
          users={orgUsers}
          positions={orgPositions}
          units={orgUnitsData}
          onTypeChange={setTargetType}
          onTargetIdsChange={setTargetIds}
          targetError={fieldErrors.targetIds}
        />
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
          minHeight={280}
          placeholder="Захидлын агуулга бичнэ үү..."
          uploadImageFn={uploadLetterImage}
        />
        {fieldErrors.body && (
          <p className="text-xs text-danger-emphasis">{fieldErrors.body}</p>
        )}
      </div>

      {error && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          {pending ? "Илгээж байна..." : "Илгээх"}
        </button>
      </div>
    </form>
  );
}
