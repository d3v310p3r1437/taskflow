"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import { Button } from "@/components/ui/button";
import { attendanceQrPath, cameraErrorText, cameraSupported } from "@/lib/attendance/scan";

const EVERY_MS = 150;
const MAX_SIDE = 640; // enough for a kiosk QR, and quick on a cheap phone

/** Reads frames on the phone itself; no picture leaves it. A found code opens /attendance/qr, which punches. */
export function QrScanner() {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [other, setOther] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let run = 0; // a camera that opens after the page was hidden or left is closed again
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const stop = () => {
      run++;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };
    const read = () => {
      if (!ctx || el.readyState < el.HAVE_CURRENT_DATA || !el.videoWidth) return;
      const scale = Math.min(1, MAX_SIDE / Math.max(el.videoWidth, el.videoHeight));
      canvas.width = Math.round(el.videoWidth * scale);
      canvas.height = Math.round(el.videoHeight * scale);
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const text = jsQR(data, width, height, { inversionAttempts: "dontInvert" })?.data;
      if (!text) return;
      const path = attendanceQrPath(text);
      if (!path) return setOther(true);
      stop();
      navigator.vibrate?.(60);
      router.replace(path);
    };
    const start = async () => {
      stop();
      const mine = run;
      if (!cameraSupported()) return setError("Камер зөвхөн хамгаалалттай (HTTPS) хаягаар нээгдэнэ. Утасныхаа камерын апп-аар уншуулна уу.");
      try {
        const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (mine !== run) return opened.getTracks().forEach((t) => t.stop());
        stream = opened;
        el.srcObject = opened;
        await el.play();
        if (mine === run) timer = setInterval(read, EVERY_MS);
      } catch (e) {
        if (mine !== run) return;
        stop();
        setError(cameraErrorText(e instanceof Error ? e.name : ""));
      }
    };
    const onVisibility = () => void (document.hidden ? stop() : start());

    void start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => { document.removeEventListener("visibilitychange", onVisibility); stop(); };
  }, [attempt, router]);

  if (error) {
    return (
      <div className="space-y-4 rounded-xl border border-border bg-card p-5 text-center">
        <p role="alert" className="text-sm text-foreground">{error}</p>
        <Button type="button" onClick={() => { setError(null); setOther(false); setAttempt((n) => n + 1); }}>Дахин оролдох</Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="relative aspect-square overflow-hidden rounded-2xl bg-muted">
        {/* playsInline: without it an iPhone opens its own full-screen player */}
        <video ref={video} muted playsInline aria-label="Камерын дүрс" className="size-full object-cover" />
        <div aria-hidden className="pointer-events-none absolute inset-[12%] rounded-2xl border-4 border-primary" />
      </div>
      <p role="status" className="min-h-10 text-center text-sm text-muted-foreground">
        {other ? "Энэ нь ирцийн QR код биш байна. Үүдний дэлгэц дээрх кодыг уншуулна уу." : "Код танигдмагц цаг автоматаар бүртгэгдэнэ."}
      </p>
    </div>
  );
}
