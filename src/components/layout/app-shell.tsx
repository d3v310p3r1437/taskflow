"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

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
 * Sidebar (md:-с дээш суурин) + mobile drawer (md:-с доош Sheet) хоёрын
 * хооронд hamburger товч ↔ нээх/хаах state-ийг эзэмшинэ. Server layout.tsx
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
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar {...sidebarProps} />

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0">
          <SheetTitle className="sr-only">Цэс</SheetTitle>
          <Sidebar
            {...sidebarProps}
            variant="drawer"
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <div className="flex flex-1 flex-col overflow-hidden">
        <Header
          photoUrl={photoUrl}
          userId={userId}
          userName={userName}
          tierColor={tierColor}
          tierIcon={tierIcon}
          onMenuClick={() => setMobileOpen(true)}
        />
        <main className="flex-1 overflow-auto p-6">{children}</main>
      </div>
    </div>
  );
}
