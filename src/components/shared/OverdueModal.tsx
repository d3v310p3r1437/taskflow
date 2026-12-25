"use client";

import { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared";
import { claimOverdueReminder } from "@/lib/tasks-overdue-seen";
import type { OverdueTask } from "@/server/jobs/tasks-due";

interface Props {
  userId: string;
  overdueTasks: OverdueTask[];
}

export function OverdueModal({ userId, overdueTasks }: Props) {
  const pathname = usePathname();
  const router   = useRouter();
  const [open, setOpen] = useState(false);
  const shown = useRef(false);

  // /tasks (all tabs, PC-11) and a task's own page are where the user acts on it
  const KNOWN_TASK_PAGES = ["new"];
  const isTaskDetail =
    pathname.startsWith("/tasks/") &&
    !KNOWN_TASK_PAGES.some((p) => pathname === `/tasks/${p}` || pathname.startsWith(`/tasks/${p}/`));
  const isSuppressed = pathname === "/tasks" || isTaskDetail;

  useEffect(() => {
    if (overdueTasks.length === 0) return;
    if (isSuppressed) return;
    // Once a day; where the browser keeps nothing, once per page load
    if (claimOverdueReminder(() => window.localStorage, userId) ?? !shown.current) setOpen(true);
    shown.current = true;
  }, [pathname, isSuppressed, overdueTasks.length, userId]);

  if (overdueTasks.length === 0) return null;

  const isSingle = overdueTasks.length === 1;
  const message  = isSingle
    ? `"${overdueTasks[0].title}"-ын ажлын гүйцэтгэх хугацаа дууссан. Хийж дуусгана уу.`
    : `Доорх ${overdueTasks.length} даалгаврын ажлын гүйцэтгэх хугацаа дууссан. Хийж дуусгана уу.`;
  const targetHref = isSingle ? `/tasks/${overdueTasks[0].id}` : "/tasks?tab=my";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-danger-emphasis shrink-0" />
            Хугацаа хэтэрсэн даалгавар
          </DialogTitle>
        </DialogHeader>

        <p className="text-sm text-foreground">{message}</p>

        {!isSingle && (
          <ul className="space-y-2 max-h-52 overflow-y-auto">
            {overdueTasks.map((task) => (
              <li key={task.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <span className="truncate text-foreground">{task.title}</span>
                <StatusBadge variant="danger" label="Хэтэрсэн" />
              </li>
            ))}
          </ul>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Хаах
          </Button>
          <Button
            onClick={() => {
              setOpen(false);
              router.push(targetHref);
            }}
          >
            Даалгавар руу очих
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
