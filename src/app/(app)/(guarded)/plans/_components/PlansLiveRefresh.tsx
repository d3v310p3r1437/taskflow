"use client";

import { useLiveRefresh, PLAN_LIVE_KINDS } from "@/lib/notifications/live";

/** Re-reads the server-rendered /plans page when a plan, item or report the user can see changes. */
export function PlansLiveRefresh() {
  useLiveRefresh(PLAN_LIVE_KINDS);
  return null;
}
