/**
 * OKR ахиц тооцоо — цэвэр функцүүд (fail-safe).
 *
 * KR%  = (current − start) / (target − start) × 100, дэлгэцэнд 0–100 capped.
 *   • binary — 0 эсвэл 100 (тийм/үгүй).
 *   • target === start → null (0-д хуваахгүй).
 * Objective ахиц = өөрийн KR-уудын энгийн дундаж (null-ыг тооцохгүй).
 *   KR байхгүй бол → дэд objective-уудын (cancelled бишийн) дундаж (fallback).
 *   Аль нь ч байхгүй бол null.
 */

import type { OkrKrUnit } from "@/db/schema/okr";

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Нэг KR-ийн ахиц хувь (0–100 capped) эсвэл тооцох боломжгүй бол null. */
export function keyResultProgress(kr: {
  unit: OkrKrUnit | string;
  startValue: number | string;
  targetValue: number | string;
  currentValue: number | string;
}): number | null {
  const start   = Number(kr.startValue);
  const target  = Number(kr.targetValue);
  const current = Number(kr.currentValue);

  if (kr.unit === "binary") {
    // Тийм/Үгүй — target-д хүрсэн эсэх (жишиг: start=0, target=1).
    return current >= target && target > start ? 100 : 0;
  }

  const denom = target - start;
  if (denom === 0 || !Number.isFinite(denom)) return null; // 0-д хуваахгүй
  const pct = ((current - start) / denom) * 100;
  if (!Number.isFinite(pct)) return null;
  return Math.round(clamp(pct, 0, 100));
}

/** Дундаж (null-уудыг хассан). Утга байхгүй бол null. */
function avgOrNull(values: (number | null)[]): number | null {
  const nums = values.filter((v): v is number => v != null);
  if (nums.length === 0) return null;
  return Math.round(nums.reduce((s, v) => s + v, 0) / nums.length);
}

/** Objective-ийн ахиц — өөрийн KR дундаж, KR байхгүй бол дэд O дундаж (cancelled хасна). */
export function objectiveProgress(node: {
  keyResults: { unit: OkrKrUnit | string; startValue: number | string; targetValue: number | string; currentValue: number | string }[];
  children: { status: string; keyResults: { unit: OkrKrUnit | string; startValue: number | string; targetValue: number | string; currentValue: number | string }[]; children: unknown[] }[];
}): number | null {
  const krProgress = avgOrNull(node.keyResults.map((kr) => keyResultProgress(kr)));
  if (krProgress != null) return krProgress;

  // fallback: дэд objective-ууд (cancelled бишийг л тооцно)
  const childValues = node.children
    .filter((c) => c.status !== "cancelled")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((c) => objectiveProgress(c as any));
  return avgOrNull(childValues);
}
