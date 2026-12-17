"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RichTextEditor } from "@/components/shared/RichTextEditor";
import { upsertVision, uploadVisionImage } from "@/server/actions/org-values";
import type { VisionData } from "@/server/actions/daily-briefing";

interface Props {
  initial: VisionData | null;
}

export function VisionForm({ initial }: Props) {
  const [visionContent,  setVisionContent]  = useState(initial?.visionContent  ?? "");
  const [missionContent, setMissionContent] = useState(initial?.missionContent ?? "");
  const [isPending, startTransition] = useTransition();

  const handleSave = () => {
    startTransition(async () => {
      const result = await upsertVision({ visionContent, missionContent });
      if (result.ok) {
        toast.success("Алсын харааны агуулга хадгалагдлаа.");
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Алсын хараа</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Байгууллагын ирээдүйн зорилт, хүсэл тэмүүлэл</p>
        </div>
        <RichTextEditor
          value={visionContent}
          onChange={setVisionContent}
          disabled={isPending}
          minHeight={200}
          placeholder="Байгууллагын алсын харааг энд бичнэ үү..."
          uploadImageFn={uploadVisionImage}
        />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Эрхэм зорилго</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Байгууллага яагаад оршин тогтнож байгаа, үндсэн зорилго</p>
        </div>
        <RichTextEditor
          value={missionContent}
          onChange={setMissionContent}
          disabled={isPending}
          minHeight={200}
          placeholder="Эрхэм зорилгыг энд бичнэ үү..."
          uploadImageFn={uploadVisionImage}
        />
      </section>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={isPending} className="gap-2">
          <Save className="h-4 w-4" />
          {isPending ? "Хадгалж байна..." : "Хадгалах"}
        </Button>
      </div>
    </div>
  );
}
