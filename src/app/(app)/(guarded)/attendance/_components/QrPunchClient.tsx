"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { punchQr } from "@/server/actions/attendance";
import { useCameraSupported } from "@/lib/attendance/use-camera";
import { ubParts } from "@/lib/utils/tz";

type State = { kind: "loading" } | { kind: "ok"; time: string } | { kind: "error"; message: string };

export function QrPunchClient({ orgId, token }: { orgId: string; token: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const camera = useCameraSupported();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // one punch per mount (StrictMode double effect)
    started.current = true;
    void punchQr(orgId, token).then((r) => {
      if (r.ok) {
        const p = ubParts(r.data.at);
        setState({ kind: "ok", time: `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}` });
      } else setState({ kind: "error", message: r.error });
    });
  }, [orgId, token]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 text-center" data-testid="qr-result">
      {state.kind === "loading" && <Loader2 className="size-16 animate-spin text-muted-foreground" aria-label="Бүртгэж байна" />}
      {state.kind === "ok" && (
        <>
          <CheckCircle2 className="size-20 text-success-emphasis" />
          <p className="text-3xl font-bold text-foreground">Бүртгэгдлээ {state.time}</p>
        </>
      )}
      {state.kind === "error" && (
        <>
          <XCircle className="size-20 text-danger-emphasis" />
          <p className="text-2xl font-semibold text-foreground">{state.message}</p>
        </>
      )}
      {state.kind === "error" && camera && (
        <Link href="/attendance/scan" className="text-sm font-medium text-primary underline md:hidden">Дахин уншуулах</Link>
      )}
      {state.kind !== "loading" && (
        <Link href="/attendance" className="text-sm text-primary underline">Миний ирц</Link>
      )}
    </div>
  );
}
