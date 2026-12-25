"use client";

import { useState } from "react";
import Link from "next/link";
import { Smartphone, X } from "lucide-react";
import { useInstallState } from "./use-install";

const KEY = "install-card-closed";
const closedBefore = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

/** Home page, phones only: once closed it never comes back; the menu keeps the link. */
export function InstallCard() {
  const state = useInstallState();
  const [closed, setClosed] = useState(false);
  if (state === "none" || closed || closedBefore()) return null;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 md:hidden" data-testid="install-card">
      <Smartphone className="size-6 shrink-0 text-primary" aria-hidden />
      <Link href="/install" className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">Утсандаа апп шиг суулгах</span>
        <span className="block text-xs text-muted-foreground">Дэлгэцийн дүрсээр шууд нээнэ. 1 минут болно.</span>
      </Link>
      <button type="button" aria-label="Дахиж харуулахгүй" className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground active:bg-muted"
        onClick={() => { try { localStorage.setItem(KEY, "1"); } catch { /* it comes back next time */ } setClosed(true); }}>
        <X className="size-5" aria-hidden />
      </button>
    </div>
  );
}
