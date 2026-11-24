"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NewMeetingForm } from "./NewMeetingForm";

/** PC-14: «Шинэ хурал» as a dialog; `?new=1` (old /meetings/new) opens it on load. */
export function NewMeetingDialog() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(params.get("new") === "1");

  function change(next: boolean) {
    setOpen(next);
    if (!next && params.get("new")) {
      const q = new URLSearchParams(params.toString());
      q.delete("new");
      router.replace(q.size ? `${pathname}?${q}` : pathname, { scroll: false });
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => change(true)}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
      >
        <Plus className="h-4 w-4" />
        Шинэ хурал
      </button>
      <Dialog open={open} onOpenChange={change}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Шинэ хурал</DialogTitle>
            <DialogDescription>Хурал үүсгэж хурлын үүрэг хуваарилах</DialogDescription>
          </DialogHeader>
          <NewMeetingForm onCancel={() => change(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
