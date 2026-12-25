"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { MobileMenu } from "@/components/layout/mobile/MobileMenu";
import { MobileTabBar } from "@/components/layout/mobile/MobileTabBar";
import { QuickActionsSheet } from "@/components/layout/mobile/QuickActions";
import { useSignOut } from "@/components/layout/use-sign-out";

interface AppShellProps {
  orgName: string | null;
  orgLogoUrl: string | null;
  hrPendingCount?: number;
  unreadAnnouncementCount?: number;
  unreadLetterCount?: number;
  unreadRequestCount?: number;
  restrictedMode?: boolean;
  complianceLocked?: boolean;
  quizTakerMode?: boolean;
  photoUrl?: string | null;
  userId?: string | null;
  userName?: string | null;
  tierColor?: string | null;
  tierIcon?: string | null;
  children: React.ReactNode;
}

/**
 * md:-с дээш sidebar, md:-с доош доод мөр + бүтэн дэлгэцийн цэс + «＋» (components/layout/mobile). Server layout.tsx
 * (2 branch: эрхтэй/session-гүй) энэ нэг client component-ыг ашигладаг тул
 * mobile зан төлөв хоёулаа адилхан.
 */
export function AppShell({
  children,
  photoUrl,
  userId,
  userName,
  tierColor,
  tierIcon,
  ...sidebarProps
}: AppShellProps) {
  const [open, setOpen] = useState<"menu" | "add" | null>(null);
  const signOut = useSignOut();
  const p = sidebarProps;
  const restricted = p.restrictedMode ? "profile" : p.quizTakerMode || p.complianceLocked ? "quiz" : null;
  const badges = {
    "/hr": p.hrPendingCount ?? 0, "/announcements": p.unreadAnnouncementCount ?? 0,
    "/letters": p.unreadLetterCount ?? 0, "/requests": p.unreadRequestCount ?? 0,
  };

  return (
    // dvh: 100vh hides the bottom bar behind a phone browser's own toolbar
    <div className="flex h-dvh overflow-hidden bg-background">
      <Sidebar {...sidebarProps} />

      <MobileMenu open={open === "menu"} onOpenChange={(o) => setOpen(o ? "menu" : null)} orgName={p.orgName}
        badges={badges} restricted={restricted !== null} onSignOut={signOut} />
      <QuickActionsSheet open={open === "add"} onOpenChange={(o) => setOpen(o ? "add" : null)} />

      <div className="flex flex-1 flex-col overflow-hidden">
        <Header
          photoUrl={photoUrl}
          userId={userId}
          userName={userName}
          tierColor={tierColor}
          tierIcon={tierIcon}
          orgName={p.orgName}
          onSignOut={signOut}
        />
        <main className="flex-1 overflow-auto p-4 md:p-6">{children}</main>
        <MobileTabBar restricted={restricted} menuBadge={restricted === null && Object.values(badges).some((n) => n > 0)}
          onAdd={() => setOpen("add")} onMenu={() => setOpen("menu")} />
      </div>
    </div>
  );
}
