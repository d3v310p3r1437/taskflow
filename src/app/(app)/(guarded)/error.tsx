"use client";

import { AlertTriangle } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";

/**
 * SEC-002: Mongolian fallback instead of Next's English "This page couldn't load".
 * Never shows the internal error text (it may hold DB / stack details).
 */
export default function GuardedError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <EmptyState
      icon={AlertTriangle}
      title="Хуудсыг ачаалахад алдаа гарлаа"
      description="Түр зуурын алдаа байж магадгүй. Дахин оролдоно уу. Алдаа давтагдвал системийн администраторт хандана уу."
      action={{ label: "Дахин оролдох", onClick: reset }}
    />
  );
}
