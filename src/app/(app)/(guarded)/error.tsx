"use client";

import { ErrorScreen } from "@/components/shared/ErrorScreen";

/** SEC-002 / 9.4: errors inside a guarded page — the app shell (sidebar, header) stays. */
export default function GuardedError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen {...props} />;
}
