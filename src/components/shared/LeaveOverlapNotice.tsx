"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { getLeaveOverlaps, type LeaveOverlap } from "@/server/actions/leave-overlap";
import { formatDate } from "@/lib/utils/format";
import { useModuleEnabled } from "@/components/providers/permissions-provider";

/**
 * LEAVE-011 / Q-40: "the due date falls on an assignee's approved annual leave" — a warning only,
 * assigning stays possible.
 */
export function LeaveOverlapNotice({ dueDate, userIds = [], positionIds = [] }: {
  dueDate: string | null | undefined;
  userIds?: string[];
  positionIds?: string[];
}) {
  const [overlaps, setOverlaps] = useState<LeaveOverlap[]>([]);
  const key = `${dueDate}|${[...userIds].sort().join(",")}|${[...positionIds].sort().join(",")}`;

  // RM-23: ээлжийн амралт модуль унтраалттай бол шалгахгүй (action нь FORBIDDEN шиднэ).
  const leaveOn = useModuleEnabled("leave");
  const active = leaveOn && !!dueDate && (userIds.length > 0 || positionIds.length > 0);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const t = setTimeout(() => {
      getLeaveOverlaps({ dueDate, userIds, positionIds })
        .then((r) => { if (!cancelled) setOverlaps(r); })
        .catch(() => { if (!cancelled) setOverlaps([]); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- \`key\` captures the inputs
  }, [key]);

  if (!active || overlaps.length === 0) return null;
  return (
    <div role="status" className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-subtle px-3 py-2 text-xs text-warning-emphasis">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p className="font-medium">Хугацаа нь ээлжийн амралттай давхцаж байна</p>
        <ul className="mt-0.5 space-y-0.5">
          {overlaps.map((o) => (
            <li key={`${o.userId}-${o.startDate}`}>{o.name}: {formatDate(o.startDate)} – {formatDate(o.endDate)}</li>
          ))}
        </ul>
        <p className="mt-0.5">Оноож болно — хугацааг тохируулах эсэхээ шийднэ үү.</p>
      </div>
    </div>
  );
}
