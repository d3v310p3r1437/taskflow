"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Save, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared";
import { RichTextEditor } from "@/components/shared/RichTextEditor";
import { upsertSafetyBriefing } from "@/server/actions/daily-briefing";
import { uploadBriefingImage } from "@/server/actions/briefing-image-upload";
import type { SafetyBriefingRow } from "@/server/actions/daily-briefing";

interface Unit {
  id:   string;
  name: string;
}

interface Props {
  units:     Unit[];
  briefings: SafetyBriefingRow[];
}

export function SafetyBriefingsClient({ units, briefings }: Props) {
  const [selectedUnitId, setSelectedUnitId] = useState<string>(units[0]?.id ?? "");
  const [contentMap, setContentMap] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    for (const b of briefings) m[b.orgUnitId] = b.content ?? "";
    return m;
  });
  const [isPending, startTransition] = useTransition();

  if (units.length === 0) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="Нэгж байхгүй байна"
        description="Байгууллагад идэвхтэй нэгж бүртгэгдээгүй байна."
      />
    );
  }

  const currentContent = contentMap[selectedUnitId] ?? "";

  const handleSave = () => {
    startTransition(async () => {
      const result = await upsertSafetyBriefing({ orgUnitId: selectedUnitId, content: currentContent });
      if (result.ok) {
        toast.success("ХАБЭА заавар хадгалагдлаа.");
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Unit selector */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">Нэгж сонгох</label>
        <div className="flex flex-wrap gap-2">
          {units.map((unit) => {
            const hasBriefing = !!(contentMap[unit.id]?.trim());
            return (
              <button
                key={unit.id}
                type="button"
                onClick={() => setSelectedUnitId(unit.id)}
                className={
                  selectedUnitId === unit.id
                    ? "rounded-lg border-2 border-primary bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary"
                    : "rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                }
              >
                {unit.name}
                {hasBriefing && (
                  <span className="ml-1.5 inline-flex h-1.5 w-1.5 rounded-full bg-success" />
                )}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Ногоон цэг — заавар оруулсан нэгж
        </p>
      </div>

      {/* Editor */}
      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {units.find((u) => u.id === selectedUnitId)?.name ?? ""} — ХАБЭА заавар
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Тус нэгжийн ажилтнууд нэвтрэхэд уг зааврыг харуулна.
          </p>
        </div>
        <RichTextEditor
          key={selectedUnitId}
          uploadImageFn={uploadBriefingImage}
          value={currentContent}
          onChange={(html) => setContentMap((prev) => ({ ...prev, [selectedUnitId]: html }))}
          disabled={isPending}
          minHeight={280}
          placeholder="ХАБЭА аюулгүй ажиллагааны зааврыг энд бичнэ үү..."
        />
      </div>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={isPending} className="gap-2">
          <Save className="h-4 w-4" />
          {isPending ? "Хадгалж байна..." : "Хадгалах"}
        </Button>
      </div>
    </div>
  );
}
