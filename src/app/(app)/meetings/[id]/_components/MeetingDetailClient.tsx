"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { StatusBadge } from "@/components/shared";
import { AddMeetingTasksDialog } from "../../_components";
import { useHasPermission } from "@/components/providers/permissions-provider";
import type { MeetingDetail, MeetingDialogData } from "@/server/actions/meetings";

const PRIORITY_LABEL: Record<string, string> = {
  low: "Бага", medium: "Дунд", high: "Өндөр", urgent: "Яаралтай",
};
const STATUS_META: Record<string, { label: string; variant: "neutral"|"info"|"warning"|"success"|"danger" }> = {
  todo:        { label: "Хийгдэхгүй",      variant: "neutral" },
  in_progress: { label: "Хийгдэж байна",   variant: "info" },
  review:      { label: "Хянагдаж байна",  variant: "warning" },
  done:        { label: "Дууссан",          variant: "success" },
  cancelled:   { label: "Цуцлагдсан",      variant: "danger" },
};
const PRIORITY_VARIANT: Record<string, "neutral"|"info"|"warning"|"danger"> = {
  low: "neutral", medium: "info", high: "warning", urgent: "danger",
};

interface Props {
  meeting: MeetingDetail;
  dialogData: MeetingDialogData;
}

export function MeetingDetailClient({ meeting, dialogData }: Props) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const canCreate = useHasPermission("meetings:create");

  return (
    <>
      {/* Add tasks button */}
      {canCreate && (
        <button
          onClick={() => setDialogOpen(true)}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          + Үүрэг нэмэх
        </button>
      )}

      {/* Task list table */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Гүйцэтгэгч</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Үүргийн гарчиг</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground w-28">Статус</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground w-16">Явц</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground w-24">Эрэмбэ</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground w-28">Хугацаа</th>
              <th className="px-4 py-3 w-10" />
            </tr>
          </thead>
          <tbody>
            {meeting.taskList.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                  Үүрэг байхгүй байна. «Үүрэг нэмэх» товч дарж нэмнэ үү.
                </td>
              </tr>
            ) : (
              meeting.taskList.map((t) => {
                const sm = STATUS_META[t.status] ?? STATUS_META.todo;
                return (
                  <tr key={t.id} className="border-t border-border hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-3">
                      <span className="font-medium text-foreground">
                        {t.assigneeName ?? "—"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-foreground">{t.title}</span>
                      {t.parentTaskId && (
                        <span className="ml-1.5 text-xs text-muted-foreground">(дэд үүрэг)</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge variant={sm.variant} label={sm.label} />
                    </td>
                    <td className="px-4 py-3 text-foreground">
                      {t.progressPercent}%
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        variant={PRIORITY_VARIANT[t.priority] ?? "neutral"}
                        label={PRIORITY_LABEL[t.priority] ?? t.priority}
                      />
                    </td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">
                      {t.dueDate ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/tasks/${t.id}`}
                        className="text-muted-foreground hover:text-primary transition-colors"
                        title="Дэлгэрэнгүй харах"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <AddMeetingTasksDialog
        meetingId={meeting.id}
        data={dialogData}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
      />
    </>
  );
}
