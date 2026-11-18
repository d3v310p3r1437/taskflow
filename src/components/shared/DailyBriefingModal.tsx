"use client";

import { useState, useTransition } from "react";
import { CheckCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RichTextContent } from "./RichTextContent";
import { acknowledgeBriefing } from "@/server/actions/daily-briefing";
import type { MyBriefingData } from "@/server/actions/daily-briefing";

interface Props {
  data:        MyBriefingData;
  orgName:     string | null;
  orgLogoUrl:  string | null;
}

export function DailyBriefingModal({ data, orgName, orgLogoUrl }: Props) {
  const [open, setOpen]       = useState(data.shouldShow);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!data.shouldShow) return null;

  // BRIEF-002: send the versions shown here, and close only when the acknowledgement was saved
  const handleAck = () => {
    startTransition(async () => {
      const result = await acknowledgeBriefing({
        visionVersion:   data.vision?.version ?? null,
        briefingVersion: data.briefing?.version ?? null,
      }).catch(() => ({ ok: false as const, error: "Алдаа гарлаа. Дахин оролдоно уу." }));
      if (result.ok) setOpen(false);
      else setError(result.error);
    });
  };

  const orgInitial = orgName ? orgName.charAt(0).toUpperCase() : "T";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!isPending) setOpen(o); }}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        {/* Header with org branding */}
        <DialogHeader className="flex-shrink-0 border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            {orgLogoUrl ? (
              <img
                src={orgLogoUrl}
                alt={orgName ?? "Лого"}
                className="h-10 w-10 rounded-xl object-contain border border-border"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground font-bold text-base shadow-sm">
                {orgInitial}
              </div>
            )}
            <div>
              <p className="text-xs text-muted-foreground leading-none mb-0.5">
                {orgName ?? "Байгууллага"}
              </p>
              <DialogTitle className="text-base font-semibold leading-snug">
                Өдөр тутмын танилцуулга
              </DialogTitle>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 min-h-0">
          {/* Vision & Mission */}
          {data.vision && (
            <div className="space-y-4">
              {data.vision.visionContent?.trim() && (
                <section>
                  <h3 className="text-sm font-semibold text-foreground mb-2 flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                    Алсын харааны агуулга
                  </h3>
                  <div className="rounded-lg bg-muted/50 border border-border p-4">
                    <RichTextContent html={data.vision.visionContent} />
                  </div>
                </section>
              )}
              {data.vision.missionContent?.trim() && (
                <section>
                  <h3 className="text-sm font-semibold text-foreground mb-2 flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                    Эрхэм зорилго
                  </h3>
                  <div className="rounded-lg bg-muted/50 border border-border p-4">
                    <RichTextContent html={data.vision.missionContent} />
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Safety Briefing */}
          {data.briefing?.content?.trim() && (
            <section>
              <h3 className="text-sm font-semibold text-foreground mb-2 flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                ХАБЭА — Аюулгүй ажиллагааны заавар
              </h3>
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 p-4">
                <RichTextContent html={data.briefing.content} />
              </div>
            </section>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="flex-shrink-0 border-t border-border px-6 py-4">
          {error && <p role="alert" className="mr-auto self-center text-sm text-destructive">{error}</p>}
          <Button onClick={handleAck} disabled={isPending} className="gap-2">
            <CheckCircle className="h-4 w-4" />
            {isPending ? "Бүртгэж байна..." : "Танилцсан"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
