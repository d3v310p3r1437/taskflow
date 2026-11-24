"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { resolveTab, tabHref, type TabDef } from "@/lib/navigation/tabs";

/** Client tab state kept in `?tab=` (for pages whose tabs load data on the client). */
export function useUrlTab<K extends string>(tabs: readonly TabDef<K>[], fallback?: K): [K | null, (key: K) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const active = resolveTab(params.get("tab") ?? undefined, tabs, fallback);
  const setTab = useCallback(
    (key: K) => router.replace(tabHref(pathname, key, new URLSearchParams(params.toString())), { scroll: false }),
    [router, pathname, params],
  );
  return [active, setTab];
}
