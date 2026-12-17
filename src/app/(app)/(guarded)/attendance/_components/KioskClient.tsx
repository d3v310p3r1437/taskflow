"use client";

import { useCallback, useEffect, useState } from "react";
import { ubDateTimeOf } from "@/lib/utils/tz";
import { getKioskQr } from "@/server/actions/attendance";

const REFRESH_MS = 25_000;

function nowText() {
  return ubDateTimeOf(new Date()).slice(11, 19);
}

export function KioskClient() {
  const [qr, setQr] = useState<{ svg: string; orgName: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clock, setClock] = useState(nowText);

  const refresh = useCallback(async () => {
    const r = await getKioskQr();
    if (r.ok) { setQr({ svg: r.data.svg, orgName: r.data.orgName }); setError(null); }
    else setError(r.error);
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const id = setInterval(() => void refresh(), REFRESH_MS);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [refresh]);

  useEffect(() => {
    const id = setInterval(() => setClock(nowText()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center gap-6 text-center" data-testid="kiosk">
      <h1 className="text-3xl font-bold text-foreground">{qr?.orgName}</h1>
      <p className="font-mono text-5xl font-semibold tabular-nums text-foreground" data-testid="kiosk-clock" suppressHydrationWarning>{clock}</p>
      {error ? (
        <p className="text-xl text-danger-emphasis" role="alert">{error}</p>
      ) : qr ? (
        <div
          className="w-[min(70vw,28rem)] overflow-hidden rounded-2xl shadow-lg [&>svg]:h-auto [&>svg]:w-full"
          data-testid="kiosk-qr"
          dangerouslySetInnerHTML={{ __html: qr.svg }}
        />
      ) : (
        <div className="size-80 animate-pulse rounded-2xl bg-muted" />
      )}
      <p className="text-xl text-muted-foreground">Утасныхаа камераар уншуулна уу</p>
    </div>
  );
}
