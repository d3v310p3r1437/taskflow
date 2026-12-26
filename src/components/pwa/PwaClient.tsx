"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { isImmersivePath } from "@/lib/navigation/mobile";
import { syncPush } from "@/lib/pwa/push";
import { isOutdated } from "@/lib/pwa/version";

const EVERY = 15 * 60_000;

/** Registers the service worker (HTTPS or localhost only), renews this browser's push registration, offers a reload after a deploy. */
export function PwaClient({ userId, pushKey }: { userId: string; pushKey: string | null }) {
  const pathname = usePathname();
  const immersive = useRef(false);
  useEffect(() => { immersive.current = isImmersivePath(pathname); }, [pathname]);

  useEffect(() => { if (pushKey) syncPush(userId, pushKey); }, [userId, pushKey]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); // the app works without it
    let last = Date.now(), told = false;
    const check = async () => {
      if (told || document.visibilityState !== "visible" || immersive.current || Date.now() - last < EVERY) return;
      last = Date.now();
      if (!(await isOutdated()) || told || immersive.current) return;
      told = true;
      toast.info("Системийн шинэ хувилбар гарлаа", {
        id: "new-version", duration: Infinity, description: "Бичиж байгаа зүйлээ хадгалаад шинэчилнэ үү.",
        action: { label: "Шинэчлэх", onClick: () => window.location.reload() },
      });
    };
    const timer = setInterval(() => void check(), 60_000);
    const seen = () => void check();
    document.addEventListener("visibilitychange", seen);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", seen); };
  }, []);
  return null;
}
