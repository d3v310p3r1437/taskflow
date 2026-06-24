"use client";

import { AlertTriangle, Info } from "lucide-react";
import type { ConflictResult } from "@/server/actions/leave-rules";

interface Props {
  result: ConflictResult;
}

export function ConflictWarning({ result }: Props) {
  const showConcurrentInfo =
    result.maxConcurrent !== null && (result.approvedCount > 0 || result.pendingCount > 0);
  const showPendingOnly =
    result.maxConcurrent === null && result.pendingCount > 0;
  const hasPairWarnings = result.conflictPairWarnings.length > 0;

  if (!showConcurrentInfo && !showPendingOnly && !hasPairWarnings) return null;

  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 px-3 py-2.5 text-sm space-y-1.5">
      {showConcurrentInfo && (
        <div className="flex items-start gap-2">
          {result.exceedsMax
            ? <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            : <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-500 dark:text-amber-500" />
          }
          <span className={
            result.exceedsMax
              ? "text-amber-800 dark:text-amber-300 font-medium"
              : "text-amber-700 dark:text-amber-400"
          }>
            Нэгжид:{" "}
            <span className="font-semibold">{result.approvedCount} зөвшөөрөгдсөн</span>
            {result.pendingCount > 0 && (
              <span className="opacity-80"> + {result.pendingCount} хүлээгдэж буй</span>
            )}
            {" "}/ дээд хязгаар: {result.maxConcurrent}
            {result.exceedsMax && (
              <span className="ml-1 font-semibold"> — хязгаар давсан!</span>
            )}
          </span>
        </div>
      )}

      {showPendingOnly && (
        <div className="flex items-start gap-2">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
          <span className="text-amber-700 dark:text-amber-400">
            Нэгжид{" "}
            <span className="font-semibold">{result.pendingCount} хүн</span>{" "}
            хүлээгдэж буй амралтын хүсэлттэй
          </span>
        </div>
      )}

      {result.conflictPairWarnings.map((w, i) => (
        <div key={i} className="flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <span className="text-amber-800 dark:text-amber-300">
            <span className="font-semibold">{w.name}</span>-тэй зэрэг амрах зохисгүй гэж тэмдэглэсэн{" "}
            <span className="opacity-70 text-xs">
              ({w.status === "approved" ? "зөвшөөрөгдсөн" : "хүлээгдэж буй"})
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

export function hasConflictWarning(result: ConflictResult): boolean {
  return result.exceedsMax || result.conflictPairWarnings.length > 0;
}
