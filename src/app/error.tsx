"use client";

import { ErrorScreen } from "@/components/shared/ErrorScreen";

/** 9.4: errors in (auth) / (change-password) pages and the (app) layout. */
export default function RootError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen {...props} fullScreen />;
}
