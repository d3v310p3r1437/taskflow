import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { ubDateOf, ubDateTimeOf } from "@/lib/utils/tz";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Returns "YYYY-MM-DD" or "—" for null/invalid dates. */
export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  if (typeof date === "string") return date.slice(0, 10) || "—";
  if (isNaN(date.getTime())) return "—";
  return ubDateOf(date);
}

/** Returns "YYYY-MM-DD HH:MM" or "—" for null/invalid dates. */
export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";
  return ubDateTimeOf(d).slice(0, 16);
}
