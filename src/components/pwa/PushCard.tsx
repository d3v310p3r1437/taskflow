"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BellRing, X } from "lucide-react";
import { isPushOn, pushSupport } from "@/lib/pwa/push";
import { useInstallState } from "./use-install";

const KEY = "push-card-closed";
const closedBefore = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const nothing = () => () => {};

/** Home page, phones only, after the app is installed: an offer, never the system question itself. */
export function PushCard({ userId }: { userId: string }) {
  const wanted = useSyncExternalStore(nothing, () => pushSupport() === "ready" && !isPushOn(userId) && !closedBefore(), () => false);
  const install = useInstallState();
  const [closed, setClosed] = useState(false);
  if (!wanted || closed || install !== "none") return null;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 md:hidden" data-testid="push-card">
      <BellRing className="size-6 shrink-0 text-primary" aria-hidden />
      <Link href="/notifications/settings" className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">Мэдэгдлийг утсандаа авах</span>
        <span className="block text-xs text-muted-foreground">Шинэ даалгавар, хүсэлтийн хариуг шууд мэднэ.</span>
      </Link>
      <button type="button" aria-label="Мэдэгдлийн саналыг хаах" className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground active:bg-muted"
        onClick={() => { try { localStorage.setItem(KEY, "1"); } catch { /* it comes back next time */ } setClosed(true); }}>
        <X className="size-5" aria-hidden />
      </button>
    </div>
  );
}
