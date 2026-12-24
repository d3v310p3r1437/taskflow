"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BellRing, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared";
import { ackPolicy, archivePolicy, publishPolicy, remindPolicy } from "@/server/actions/policies";

export function AckPanel({ policyId, versionId, dueDate, overdue }: { policyId: string; versionId: string; dueDate: string | null; overdue: boolean }) {
  const router = useRouter();
  const [read, setRead] = useState(false);
  const [pending, start] = useTransition();
  const confirm = () => start(async () => {
    const res = await ackPolicy({ policyId, versionId });
    if (res.ok) toast.success("Танилцсаныг баталгаажууллаа.");
    else toast.error(res.error);
    router.refresh();
  });
  return (
    <section aria-label="Танилцсанаа баталгаажуулах" className="space-y-3 rounded-xl border border-border bg-card p-5" data-testid="policy-ack">
      {dueDate && <p className={overdue ? "text-sm text-danger-emphasis" : "text-sm text-muted-foreground"}>{overdue ? "Танилцах хугацаа хэтэрсэн" : "Танилцах хугацаа"}: {dueDate}</p>}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={read} onChange={(e) => setRead(e.target.checked)} /> Журмыг уншиж, ойлголоо
      </label>
      <Button onClick={confirm} disabled={!read || pending}>{pending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Баталгаажуулах</Button>
    </section>
  );
}

const TEXT = {
  publish: { title: "Хувилбарыг нийтлэх үү?", description: "Хамаарах ажилтнуудад мэдэгдэл очно. Нийтэлсэн хувилбарыг засах боломжгүй, өөрчлөхдөө шинэ хувилбар гаргана.", confirm: "Нийтлэх", done: "Журам нийтлэгдлээ." },
  archive: { title: "Журмыг архивлах уу?", description: "Ажилтнуудад харагдахаа болино. Танилцсан бүртгэл хадгалагдана. Буцаан идэвхжүүлэх боломжгүй.", confirm: "Архивлах", done: "Журмыг архивлалаа." },
};

export function ManagerButtons({ id, canPublish }: { id: string; canPublish: boolean }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<keyof typeof TEXT | null>(null);
  async function confirm() {
    if (!dialog) return;
    const res = dialog === "publish" ? await publishPolicy({ id }) : await archivePolicy({ id });
    if (res.ok) toast.success(TEXT[dialog].done);
    else toast.error(res.error);
    router.refresh();
  }
  return (
    <>
      {canPublish && <Button onClick={() => setDialog("publish")}>Нийтлэх</Button>}
      <Button variant="outline" onClick={() => setDialog("archive")}>Архивлах</Button>
      {dialog && (
        <ConfirmDialog open onOpenChange={(o) => { if (!o) setDialog(null); }} title={TEXT[dialog].title} description={TEXT[dialog].description}
          confirmLabel={TEXT[dialog].confirm} cancelLabel="Буцах" variant={dialog === "publish" ? "default" : "destructive"} onConfirm={confirm} />
      )}
    </>
  );
}

export function RemindButton({ id, count }: { id: string; count: number }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" disabled={pending || count === 0} onClick={() => start(async () => {
      const res = await remindPolicy({ id });
      if (res.ok) toast.success(`${res.data.count} хүнд сануулга илгээлээ.`);
      else toast.error(res.error);
    })}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />} Сануулах ({count})
    </Button>
  );
}
