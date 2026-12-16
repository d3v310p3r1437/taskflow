"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useIsPathEnabled } from "@/components/providers/permissions-provider";

/**
 * RM-23: client-side half of the module route guard. A soft navigation (Link / router.push, e.g. an
 * old notification link) re-renders only the changed segments, so the (guarded)/layout check does
 * not run again; this catches it. Hard loads are redirected by the layout before any render; data
 * stays protected on the server (requireModule / stripped permissions).
 */
export function ModuleRouteGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const isPathEnabled = useIsPathEnabled();
  const blocked = !!pathname && !isPathEnabled(pathname);

  useEffect(() => {
    if (blocked) router.replace("/module-disabled");
  }, [blocked, router]);

  return null;
}
