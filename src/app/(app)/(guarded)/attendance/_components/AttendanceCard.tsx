"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Clock, LogIn, LogOut, ScanLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { punchWeb } from "@/server/actions/attendance";
import { useCameraSupported } from "@/lib/attendance/use-camera";
import type { TodayCardData } from "@/lib/attendance/rows";

const KIND_TEXT: Record<Exclude<TodayCardData["kind"], "work">, string> = {
  day_off: "Өнөөдөр амралтын өдөр",
  holiday: "Өнөөдөр баярын өдөр",
  leave: "Та өнөөдөр чөлөөтэй",
  trip: "Та өнөөдөр томилолттой",
};

/** Today's attendance + «Ирлээ/Явлаа». Used on the dashboard and on /attendance (no self-link there). */
export function AttendanceCard({ data, showMonthLink = true }: { data: TodayCardData; showMonthLink?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const camera = useCameraSupported();
  const direction = data.hasIn ? "out" : "in";

  function onPunch() {
    setError(null);
    start(async () => {
      const r = await punchWeb(direction);
      if (!r.ok) {
        setError(r.error);
        toast.error(r.error);
        return;
      }
      toast.success(direction === "in" ? "Ирсэн цаг бүртгэгдлээ" : "Явсан цаг бүртгэгдлээ");
      router.refresh();
    });
  }

  return (
    <div className="rounded-xl border border-border bg-card p-5" style={{ boxShadow: "var(--shadow)" }} data-testid="attendance-card">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-info/10 text-info-emphasis"><Clock className="h-5 w-5" /></span>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Өнөөдрийн ирц</h2>
            <p className="text-xs text-muted-foreground" data-volatile>
              {data.kind === "work" ? `Ажлын цаг ${data.planned}` : KIND_TEXT[data.kind]}
            </p>
          </div>
        </div>
        {showMonthLink && (
          <Link href="/attendance" className="text-xs text-foreground underline underline-offset-2 hover:no-underline">Сарын ирц</Link>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
        <div><dt className="text-xs text-muted-foreground">Ирсэн</dt><dd className="font-medium text-foreground" data-testid="attendance-first-in" data-volatile>{data.firstIn}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Явсан</dt><dd className="font-medium text-foreground" data-volatile>{data.lastOut}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Төлөв</dt><dd className="font-medium text-foreground" data-volatile>{data.statusLabel}</dd></div>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {data.canWeb ? (
          <Button type="button" onClick={onPunch} disabled={pending} className="gap-2">
            {direction === "in" ? <LogIn className="h-4 w-4" /> : <LogOut className="h-4 w-4" />}
            {direction === "in" ? "Ирлээ" : "Явлаа"}
          </Button>
        ) : data.qrOnly ? (
          <p className="text-sm text-muted-foreground">Үүдний QR кодыг уншуулна уу</p>
        ) : null}
        {data.canQr && camera && (
          <Button asChild variant={data.canWeb ? "outline" : "default"} className="gap-2 md:hidden">
            <Link href="/attendance/scan"><ScanLine className="h-4 w-4" />QR уншуулах</Link>
          </Button>
        )}
        {error && <p role="alert" className="w-full text-sm text-danger-emphasis">{error}</p>}
      </div>
    </div>
  );
}
