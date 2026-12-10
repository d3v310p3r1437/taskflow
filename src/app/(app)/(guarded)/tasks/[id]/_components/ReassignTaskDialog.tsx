"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserRoundCog, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getReassignCandidates, reassignTask, type AssignableUser } from "@/server/actions/tasks";

/** RM-04 / Q-36: change the task's assignee (giver, their substitute or tasks:assign:org). */
export function ReassignTaskDialog({ taskId, currentAssignee }: { taskId: string; currentAssignee: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [candidates, setCandidates] = useState<AssignableUser[] | null>(null);
  const [assigneeId, setAssigneeId] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function openDialog() {
    setOpen(true);
    setError(null);
    setAssigneeId("");
    setReason("");
    setCandidates(null);
    const res = await getReassignCandidates(taskId);
    if (!res.ok) { setError(res.error); setCandidates([]); return; }
    setCandidates(res.data);
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await reassignTask({ taskId, assigneeId, reason });
      if (!res.ok) {
        setError(res.fieldErrors?.assigneeId ?? res.fieldErrors?.reason ?? res.error);
        return;
      }
      toast.success("Даалгавар шилжүүлэгдлээ");
      setOpen(false);
      router.refresh();
    } catch {
      setError("Холболтын алдаа гарлаа.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={openDialog}>
        <UserRoundCog className="h-4 w-4 mr-1.5" />
        Шилжүүлэх
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Даалгавар шилжүүлэх</DialogTitle>
            <DialogDescription>Одоогийн авагч: {currentAssignee}. Шалтгаан түүхэнд бичигдэж, хоёр авагчид мэдэгдэл очно.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="reassign-to" className="text-sm font-medium text-foreground">Шинэ авагч</label>
              {candidates === null ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Ачаалж байна…</p>
              ) : (
                <select
                  id="reassign-to"
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
                >
                  <option value="">— Сонгох —</option>
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.lastName} {c.firstName}{c.unitName ? ` — ${c.unitName}` : ""}{c.positionName ? `, ${c.positionName}` : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="reassign-reason" className="text-sm font-medium text-foreground">Шалтгаан</label>
              <Textarea id="reassign-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Жишээ: авагч чөлөөтэй" />
            </div>
            {error && <p role="alert" className="text-sm text-danger-emphasis">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Болих</Button>
            <Button onClick={save} disabled={saving || !assigneeId || !reason.trim()}>
              {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Шилжүүлэх
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
