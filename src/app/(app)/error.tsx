"use client";

import { ErrorScreen } from "@/components/shared/ErrorScreen";

/** 9.4: errors thrown by the (guarded) layout itself or by /my-profile — rendered inside the AppShell <main>. */
export default function AppError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen {...props} />;
}
