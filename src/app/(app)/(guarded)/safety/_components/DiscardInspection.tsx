"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared";
import { discardInspection } from "@/server/actions/safety-inspections";

export function DiscardInspection({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  async function confirm() {
    const res = await discardInspection({ id });
    if (!res.ok) { toast.error(res.error); router.refresh(); return; }
    toast.success("Үзлэгийг устгалаа.");
    router.push("/safety/inspections");
  }
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>Устгах</Button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title="Дуусаагүй үзлэгийг устгах уу?" description="Бөглөсөн хариултууд устаж, сэргээх боломжгүй." confirmLabel="Устгах" cancelLabel="Болих" variant="destructive" onConfirm={confirm} />
    </>
  );
}
