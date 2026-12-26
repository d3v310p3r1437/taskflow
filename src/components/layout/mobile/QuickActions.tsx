"use client";

import Link from "next/link";
import { useModules, usePermissions } from "@/components/providers/permissions-provider";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { quickActions, SCAN_HREF } from "@/lib/navigation/mobile";
import { useCameraSupported } from "@/lib/attendance/use-camera";

/** Big buttons for what an employee starts most often (the «＋» sheet and the phone home page). */
export function QuickActionGrid({ onNavigate }: { onNavigate?: () => void }) {
  const camera = useCameraSupported();
  const items = quickActions(usePermissions(), useModules()).filter((i) => camera || i.href !== SCAN_HREF);
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Одоогоор үйлдэл алга.</p>;
  return (
    <ul className="grid grid-cols-2 gap-3">
      {items.map(({ href, label, icon: Icon }) => (
        <li key={href}>
          <Link href={href} prefetch={false} onClick={onNavigate}
            className="flex h-full min-h-14 items-center gap-3 rounded-xl border border-border bg-background px-3 py-2 text-sm font-medium text-foreground active:bg-muted">
            <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden />{label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function QuickActionsSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="gap-4 rounded-t-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:hidden">
        <div>
          <SheetTitle>Юу хийх вэ?</SheetTitle>
          <SheetDescription className="mt-1">Хүсэлт гаргах, мэдээлэх</SheetDescription>
        </div>
        <QuickActionGrid onNavigate={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}
