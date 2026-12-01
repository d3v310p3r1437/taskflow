"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { StatusScreen } from "./StatusScreen";

/**
 * Body of every `error.tsx` boundary (9.4, SEC-002): Mongolian copy, retry, home link and
 * Next's digest (matches the server log line). The internal message is never shown.
 */
export function ErrorScreen({
  error,
  reset,
  fullScreen = false,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  fullScreen?: boolean;
}) {
  useEffect(() => {
    // Browser console only — server errors are already logged by Next with the same digest.
    console.error("[error-boundary]", error.digest ?? error.name);
  }, [error]);

  return (
    <StatusScreen
      icon={AlertTriangle}
      tone="danger"
      title="Хуудсыг ачаалахад алдаа гарлаа"
      description="Түр зуурын алдаа байж магадгүй. Дахин оролдоно уу. Алдаа давтагдвал доорх кодыг системийн администраторт өгнө үү."
      digest={error.digest}
      onRetry={reset}
      fullScreen={fullScreen}
    />
  );
}
