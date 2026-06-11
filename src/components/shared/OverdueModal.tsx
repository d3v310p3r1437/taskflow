"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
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
import type { OverdueTask } from "@/server/actions/tasks";

interface Props {
  overdueTasks: OverdueTask[];
}

const SESSION_KEY = "overdue_modal_shown";

export function OverdueModal({ overdueTasks }: Props) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (overdueTasks.length === 0) return;
    if (sessionStorage.getItem(SESSION_KEY)) return;
    setOpen(true);
    sessionStorage.setItem(SESSION_KEY, "1");
  }, [overdueTasks.length]);

  if (overdueTasks.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive shrink-0" />
            Хугацаа хэтэрсэн даалгавар
          </DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">
          Танд хугацаа хэтэрсэн{" "}
          <span className="font-semibold text-destructive">{overdueTasks.length}</span>{" "}
          даалгавар байна. Аль болох хурдан хийж дуусгана уу.
        </p>

        <ul className="space-y-2 max-h-60 overflow-y-auto">
          {overdueTasks.map((task) => (
            <li key={task.id}>
              <Link
                href={`/tasks/${task.id}`}
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-muted transition-colors"
              >
                <span className="truncate text-foreground">{task.title}</span>
                <StatusBadge variant="danger" label="Хугацаа хэтэрсэн" />
              </Link>
            </li>
          ))}
        </ul>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Хаах
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
