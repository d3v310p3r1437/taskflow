"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, Shield, Medal, BookOpen, Loader2, Accessibility } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog, FileAttachment, StatusBadge, type StatusVariant } from "@/components/shared";
import {
  upsertMilitary,
  upsertAward, deleteAward,
  upsertWork, deleteWork,
  upsertDisabilityRecord, deleteDisabilityRecord,
} from "@/server/actions/employee-extra";
import { formatDate } from "@/lib/utils/format";
import { requestEntityChange } from "@/server/actions/employee-change-requests";
import type { PendingRequestRef } from "@/server/actions/employee-change-requests";
import {
  AWARD_TYPES, AWARD_TYPE_LABELS,
  WORK_TYPES,  WORK_TYPE_LABELS,
} from "@/db/schema/employee-extra";
import type { EmployeeMilitary, EmployeeAward, EmployeeWork, EmployeeDisabilityRecord } from "@/db/schema";

interface Props {
  profileId:          string;
  canWrite:           boolean;
  military:           EmployeeMilitary | null;
  awards:             EmployeeAward[];
  works:              EmployeeWork[];
  disabilityRecords?: EmployeeDisabilityRecord[];
  isOwnProfile?:      boolean;
  pendingRequests?:   PendingRequestRef[];
}

// ── Pending badge ─────────────────────────────────────────────

function PendingBadge() {
  return <StatusBadge variant="warning" label="Хүлээгдэж буй" />;
}

// ── Military section ──────────────────────────────────────────

function MilitarySection({
  profileId, canWrite, military, isOwnProfile, pendingRequests,
}: {
  profileId:       string;
  canWrite:        boolean;
  military:        EmployeeMilitary | null;
  isOwnProfile?:   boolean;
  pendingRequests: PendingRequestRef[];
}) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({
    served:       military?.served       ?? false,
    militaryIdNo: military?.militaryIdNo ?? "",
    serviceType:  military?.serviceType  ?? "",
  });
  const [pending, start] = useTransition();

  const hasMilPending = pendingRequests.some(r => r.entityType === "military");

  const openEdit = () => {
    setForm({
      served:       military?.served       ?? false,
      militaryIdNo: military?.militaryIdNo ?? "",
      serviceType:  military?.serviceType  ?? "",
    });
    setEdit(true);
  };

  const handleSave = () => {
    start(async () => {
      if (isOwnProfile) {
        const payload: Record<string, string | null> = {
          served:       form.served ? "true" : "false",
          militaryIdNo: form.militaryIdNo || null,
          serviceType:  form.serviceType  || null,
        };
        const r = await requestEntityChange("military", "update", null, payload);
        if (r.ok) {
          toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ.");
          setEdit(false);
          router.refresh();
        } else {
          toast.error(r.error);
        }
      } else {
        const r = await upsertMilitary(profileId, form);
        if (r.ok) {
          toast.success("Хадгалагдлаа");
          setEdit(false);
          router.refresh();
        } else {
          toast.error(r.error);
        }
      }
    });
  };

  const showEdit = canWrite || !!isOwnProfile;

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <Shield className="h-4 w-4 text-primary" />
          Цэргийн алба
          {hasMilPending && <PendingBadge />}
        </div>
        {showEdit && (
          <Button size="sm" variant="outline" onClick={openEdit} className="gap-1.5">
            <Pencil className="h-3.5 w-3.5" />
            {isOwnProfile ? "Хүсэлт гаргах" : "Засах"}
          </Button>
        )}
      </div>

      <div className="px-5 py-4">
        {military ? (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground mb-0.5">Цэргийн алба хааж байсан эсэх</dt>
              <dd className="font-medium">{military.served ? "Тийм" : "Үгүй"}</dd>
            </div>
            {military.militaryIdNo && (
              <div>
                <dt className="text-xs text-muted-foreground mb-0.5">Цэргийн дэвтрийн дугаар</dt>
                <dd className="font-medium font-mono">{military.militaryIdNo}</dd>
              </div>
            )}
            {military.serviceType && (
              <div className="col-span-full">
                <dt className="text-xs text-muted-foreground mb-0.5">Албаны төрөл / тэмдэглэл</dt>
                <dd className="whitespace-pre-wrap">{military.serviceType}</dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-2">Бүртгэл байхгүй</p>
        )}
      </div>

      <Dialog open={edit} onOpenChange={v => { if (!v) setEdit(false); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Цэргийн алба засах</DialogTitle>
            <DialogDescription>Цэргийн алба хааж байсан эсэх болон дэлгэрэнгүй мэдээлэл</DialogDescription>
          </DialogHeader>

          {isOwnProfile && (
            <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30 rounded-lg px-3 py-2">
              Өөрчлөлт нь HR батласны дараа хэрэгжинэ.
            </p>
          )}

          <div className="space-y-4 py-1">
            <div className="flex items-center gap-2">
              <Checkbox
                id="served"
                checked={form.served}
                onCheckedChange={v => setForm(f => ({ ...f, served: !!v }))}
              />
              <Label htmlFor="served">Цэргийн алба хааж байсан</Label>
            </div>
            <div className="space-y-1.5">
              <Label>Цэргийн дэвтрийн дугаар</Label>
              <Input
                value={form.militaryIdNo}
                onChange={e => setForm(f => ({ ...f, militaryIdNo: e.target.value }))}
                placeholder="Дугаар"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Албаны төрөл / тэмдэглэл</Label>
              <Textarea
                value={form.serviceType}
                onChange={e => setForm(f => ({ ...f, serviceType: e.target.value }))}
                placeholder="Нэр томьёо, хугацаа, дэлгэрэнгүй..."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(false)} disabled={pending}>Цуцлах</Button>
            <Button onClick={handleSave} disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isOwnProfile ? "Хүсэлт илгээх" : "Хадгалах"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Awards section ────────────────────────────────────────────

type AwardForm = { id?: string; awardType: string; awardName: string; orderNo: string; awardedDate: string; awardFileUrl: string };
const AWARD_EMPTY: AwardForm = { awardType: "tor", awardName: "", orderNo: "", awardedDate: "", awardFileUrl: "" };

const AWARD_VARIANT: Record<string, StatusVariant> = {
  tor:         "warning",
  salbur:      "info",
  baiguullaga: "success",
};

function AwardsSection({
  profileId, canWrite, awards, isOwnProfile, pendingRequests,
}: {
  profileId:       string;
  canWrite:        boolean;
  awards:          EmployeeAward[];
  isOwnProfile?:   boolean;
  pendingRequests: PendingRequestRef[];
}) {
  const router = useRouter();
  const [open, setOpen]         = useState(false);
  const [form, setForm]         = useState<AwardForm>(AWARD_EMPTY);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pending, start]        = useTransition();

  const hasAwardPending = (id: string) =>
    pendingRequests.some(r => r.entityType === "award" && r.targetId === id);
  const hasPendingAdd = pendingRequests.some(r => r.entityType === "award" && r.action === "add");

  const openAdd  = () => { setForm(AWARD_EMPTY); setOpen(true); };
  const openEdit = (a: EmployeeAward) => {
    setForm({ id: a.id, awardType: a.awardType, awardName: a.awardName, orderNo: a.orderNo ?? "", awardedDate: a.awardedDate ?? "", awardFileUrl: a.awardFileUrl ?? "" });
    setOpen(true);
  };

  const handleSave = () => {
    start(async () => {
      if (isOwnProfile) {
        const action = form.id ? "update" : "add";
        const payload: Record<string, string | null> = {
          awardType:    form.awardType    || null,
          awardName:    form.awardName    || null,
          orderNo:      form.orderNo      || null,
          awardedDate:  form.awardedDate  || null,
          awardFileUrl: form.awardFileUrl || null,
        };
        const r = await requestEntityChange("award", action, form.id ?? null, payload);
        if (r.ok) { toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ."); setOpen(false); router.refresh(); }
        else toast.error(r.error);
      } else {
        const r = await upsertAward(profileId, form);
        if (r.ok) { toast.success("Хадгалагдлаа"); setOpen(false); router.refresh(); }
        else toast.error(r.error);
      }
    });
  };

  const handleDelete = (id: string) => {
    start(async () => {
      if (isOwnProfile) {
        const r = await requestEntityChange("award", "delete", id, {});
        if (r.ok) { toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ."); setDeleteId(null); router.refresh(); }
        else toast.error(r.error);
      } else {
        const r = await deleteAward(profileId, id);
        if (r.ok) { toast.success("Устгагдлаа"); setDeleteId(null); router.refresh(); }
        else toast.error(r.error);
      }
    });
  };

  const showEdit = canWrite || !!isOwnProfile;

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <Medal className="h-4 w-4 text-primary" />
          Шагнал, тэмдэглэл
          <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{awards.length}</span>
          {hasPendingAdd && <PendingBadge />}
        </div>
        {showEdit && (
          <Button size="sm" variant="outline" onClick={openAdd} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            {isOwnProfile ? "Хүсэлт гаргах" : "Нэмэх"}
          </Button>
        )}
      </div>

      {awards.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground text-center">Бүртгэл байхгүй</p>
      ) : (
        <ul className="divide-y divide-border">
          {awards.map(a => (
            <li key={a.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-sm text-foreground">{a.awardName}</span>
                  <StatusBadge
                    variant={AWARD_VARIANT[a.awardType] ?? "neutral"}
                    label={AWARD_TYPE_LABELS[a.awardType as keyof typeof AWARD_TYPE_LABELS] ?? a.awardType}
                  />
                  {hasAwardPending(a.id) && <PendingBadge />}
                </div>
                <div className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                  {a.orderNo     && <span>Тушаал: {a.orderNo}</span>}
                  {a.awardedDate && <span>Огноо: {a.awardedDate}</span>}
                </div>
                {a.awardFileUrl && (
                  <FileAttachment value={a.awardFileUrl} onChange={() => {}} folder="hr-docs" canEdit={false} />
                )}
              </div>
              {showEdit && (
                <div className="flex shrink-0 gap-1">
                  <button onClick={() => openEdit(a)} className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => setDeleteId(a.id)} className="rounded p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={v => { if (!v) setOpen(false); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? "Шагнал засах" : "Шагнал нэмэх"}</DialogTitle>
            <DialogDescription>Төрийн болон байгууллагын шагнал, тэмдэглэлийн мэдээлэл</DialogDescription>
          </DialogHeader>

          {isOwnProfile && (
            <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30 rounded-lg px-3 py-2">
              Өөрчлөлт нь HR батласны дараа хэрэгжинэ.
            </p>
          )}

          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label>Шагналын төрөл <span className="text-destructive">*</span></Label>
              <Select value={form.awardType} onValueChange={v => setForm(f => ({ ...f, awardType: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {AWARD_TYPES.map(t => (
                    <SelectItem key={t} value={t}>{AWARD_TYPE_LABELS[t]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Шагналын нэр <span className="text-destructive">*</span></Label>
              <Input value={form.awardName} onChange={e => setForm(f => ({ ...f, awardName: e.target.value }))} placeholder="Шагналын нэр" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Тушаалын дугаар</Label>
                <Input value={form.orderNo} onChange={e => setForm(f => ({ ...f, orderNo: e.target.value }))} placeholder="А/123" />
              </div>
              <div className="space-y-1.5">
                <Label>Шагнасан огноо</Label>
                <Input type="date" value={form.awardedDate} onChange={e => setForm(f => ({ ...f, awardedDate: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Шагналын баримт</Label>
              <FileAttachment
                value={form.awardFileUrl || null}
                onChange={url => setForm(f => ({ ...f, awardFileUrl: url ?? "" }))}
                folder="hr-docs"
                label="Баримт хавсаргах"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Цуцлах</Button>
            <Button onClick={handleSave} disabled={pending || !form.awardName}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isOwnProfile ? "Хүсэлт илгээх" : "Хадгалах"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={v => { if (!v) setDeleteId(null); }}
        title={isOwnProfile ? "Устгах хүсэлт илгээх үү?" : "Устгах уу?"}
        description={isOwnProfile ? "HR батласны дараа устгагдана." : "Энэ шагналын бүртгэлийг устгах уу?"}
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={async () => { if (deleteId) { await handleDelete(deleteId); } }}
      />
    </div>
  );
}

// ── Works section ─────────────────────────────────────────────

type WorkForm = { id?: string; workTitle: string; workType: string; publishedDate: string; description: string };
const WORK_EMPTY: WorkForm = { workTitle: "", workType: "oguulel", publishedDate: "", description: "" };

const WORK_VARIANT: Record<string, StatusVariant> = {
  nom:      "purple",
  oguulel:  "info",
  sudalgaa: "success",
  busad:    "neutral",
};

function WorksSection({
  profileId, canWrite, works, isOwnProfile, pendingRequests,
}: {
  profileId:       string;
  canWrite:        boolean;
  works:           EmployeeWork[];
  isOwnProfile?:   boolean;
  pendingRequests: PendingRequestRef[];
}) {
  const router = useRouter();
  const [open, setOpen]         = useState(false);
  const [form, setForm]         = useState<WorkForm>(WORK_EMPTY);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pending, start]        = useTransition();

  const hasWorkPending = (id: string) =>
    pendingRequests.some(r => r.entityType === "work" && r.targetId === id);
  const hasPendingAdd = pendingRequests.some(r => r.entityType === "work" && r.action === "add");

  const openAdd  = () => { setForm(WORK_EMPTY); setOpen(true); };
  const openEdit = (w: EmployeeWork) => {
    setForm({ id: w.id, workTitle: w.workTitle, workType: w.workType, publishedDate: w.publishedDate ?? "", description: w.description ?? "" });
    setOpen(true);
  };

  const handleSave = () => {
    start(async () => {
      if (isOwnProfile) {
        const action = form.id ? "update" : "add";
        const payload: Record<string, string | null> = {
          workTitle:     form.workTitle     || null,
          workType:      form.workType      || null,
          publishedDate: form.publishedDate || null,
          description:   form.description   || null,
        };
        const r = await requestEntityChange("work", action, form.id ?? null, payload);
        if (r.ok) { toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ."); setOpen(false); router.refresh(); }
        else toast.error(r.error);
      } else {
        const r = await upsertWork(profileId, form);
        if (r.ok) { toast.success("Хадгалагдлаа"); setOpen(false); router.refresh(); }
        else toast.error(r.error);
      }
    });
  };

  const handleDelete = (id: string) => {
    start(async () => {
      if (isOwnProfile) {
        const r = await requestEntityChange("work", "delete", id, {});
        if (r.ok) { toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ."); setDeleteId(null); router.refresh(); }
        else toast.error(r.error);
      } else {
        const r = await deleteWork(profileId, id);
        if (r.ok) { toast.success("Устгагдлаа"); setDeleteId(null); router.refresh(); }
        else toast.error(r.error);
      }
    });
  };

  const showEdit = canWrite || !!isOwnProfile;

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <BookOpen className="h-4 w-4 text-primary" />
          Бүтээл, нийтлэл
          <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{works.length}</span>
          {hasPendingAdd && <PendingBadge />}
        </div>
        {showEdit && (
          <Button size="sm" variant="outline" onClick={openAdd} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            {isOwnProfile ? "Хүсэлт гаргах" : "Нэмэх"}
          </Button>
        )}
      </div>

      {works.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground text-center">Бүртгэл байхгүй</p>
      ) : (
        <ul className="divide-y divide-border">
          {works.map(w => (
            <li key={w.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-sm text-foreground">{w.workTitle}</span>
                  <StatusBadge
                    variant={WORK_VARIANT[w.workType] ?? "neutral"}
                    label={WORK_TYPE_LABELS[w.workType as keyof typeof WORK_TYPE_LABELS] ?? w.workType}
                  />
                  {hasWorkPending(w.id) && <PendingBadge />}
                </div>
                <div className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                  {w.publishedDate && <span>Огноо: {w.publishedDate}</span>}
                  {w.description   && <span className="line-clamp-1">{w.description}</span>}
                </div>
              </div>
              {showEdit && (
                <div className="flex shrink-0 gap-1">
                  <button onClick={() => openEdit(w)} className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => setDeleteId(w.id)} className="rounded p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={v => { if (!v) setOpen(false); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? "Бүтээл засах" : "Бүтээл нэмэх"}</DialogTitle>
            <DialogDescription>Ном, өгүүлэл, судалгаа болон бусад бүтээлийн мэдээлэл</DialogDescription>
          </DialogHeader>

          {isOwnProfile && (
            <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30 rounded-lg px-3 py-2">
              Өөрчлөлт нь HR батласны дараа хэрэгжинэ.
            </p>
          )}

          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label>Гарчиг <span className="text-destructive">*</span></Label>
              <Input value={form.workTitle} onChange={e => setForm(f => ({ ...f, workTitle: e.target.value }))} placeholder="Бүтээлийн гарчиг" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Төрөл <span className="text-destructive">*</span></Label>
                <Select value={form.workType} onValueChange={v => setForm(f => ({ ...f, workType: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {WORK_TYPES.map(t => (
                      <SelectItem key={t} value={t}>{WORK_TYPE_LABELS[t]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Нийтэлсэн огноо</Label>
                <Input type="date" value={form.publishedDate} onChange={e => setForm(f => ({ ...f, publishedDate: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Тайлбар</Label>
              <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Хэвлэгдсэн газар, хуудасны дугаар..." rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Цуцлах</Button>
            <Button onClick={handleSave} disabled={pending || !form.workTitle}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isOwnProfile ? "Хүсэлт илгээх" : "Хадгалах"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={v => { if (!v) setDeleteId(null); }}
        title={isOwnProfile ? "Устгах хүсэлт илгээх үү?" : "Устгах уу?"}
        description={isOwnProfile ? "HR батласны дараа устгагдана." : "Энэ бүтээлийн бүртгэлийг устгах уу?"}
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={async () => { if (deleteId) { await handleDelete(deleteId); } }}
      />
    </div>
  );
}

// ── Disability records section (Хөдөлмөрийн чадвар алдалт) ─────
// Зөвхөн ХН (canWrite). Идэвхтэй бичлэг → ээлжийн амралтын суурь 15→20.

type DisabilityForm = {
  id?: string;
  startDate: string;
  endDate: string;
  indefinite: boolean;
  percentage: string;
  documentNumber: string;
  diseaseName: string;
  diseaseCode: string;
};
const DISABILITY_EMPTY: DisabilityForm = {
  startDate: "", endDate: "", indefinite: false,
  percentage: "", documentNumber: "", diseaseName: "", diseaseCode: "",
};

function DisabilitySection({
  profileId, canWrite, records,
}: {
  profileId: string;
  canWrite:  boolean;
  records:   EmployeeDisabilityRecord[];
}) {
  const router = useRouter();
  const [open, setOpen]         = useState(false);
  const [form, setForm]         = useState<DisabilityForm>(DISABILITY_EMPTY);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pending, start]        = useTransition();

  const openAdd  = () => { setForm(DISABILITY_EMPTY); setOpen(true); };
  const openEdit = (r: EmployeeDisabilityRecord) => {
    setForm({
      id:             r.id,
      startDate:      r.startDate,
      endDate:        r.endDate ?? "",
      indefinite:     r.endDate === null,
      percentage:     r.percentage != null ? String(r.percentage) : "",
      documentNumber: r.documentNumber ?? "",
      diseaseName:    r.diseaseName ?? "",
      diseaseCode:    r.diseaseCode ?? "",
    });
    setOpen(true);
  };

  const handleSave = () => {
    start(async () => {
      const payload = {
        id:             form.id,
        startDate:      form.startDate,
        endDate:        form.indefinite ? "" : form.endDate,
        percentage:     form.percentage,
        documentNumber: form.documentNumber,
        diseaseName:    form.diseaseName,
        diseaseCode:    form.diseaseCode,
      };
      const r = await upsertDisabilityRecord(profileId, payload);
      if (r.ok) { toast.success("Хадгалагдлаа"); setOpen(false); router.refresh(); }
      else toast.error(r.error);
    });
  };

  const handleDelete = (id: string) => {
    start(async () => {
      const r = await deleteDisabilityRecord(profileId, id);
      if (r.ok) { toast.success("Устгагдлаа"); setDeleteId(null); router.refresh(); }
      else toast.error(r.error);
    });
  };

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <Accessibility className="h-4 w-4 text-primary" />
          Хөдөлмөрийн чадвар алдалт
          <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{records.length}</span>
        </div>
        {canWrite && (
          <Button size="sm" variant="outline" onClick={openAdd} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            Нэмэх
          </Button>
        )}
      </div>

      <div className="px-5 py-3 border-b border-border bg-muted/30">
        <p className="text-xs text-muted-foreground">
          Идэвхтэй бүртгэлтэй бол тухайн жилийн ээлжийн амралтын суурь хугацаа автоматаар 15 → 20 хоног болно
          (Хөдөлмөрийн тухай хууль 99.2).
        </p>
      </div>

      {records.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground text-center">Бүртгэл байхгүй</p>
      ) : (
        <ul className="divide-y divide-border">
          {records.map(r => (
            <li key={r.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <span className="font-medium text-foreground">
                    {formatDate(r.startDate)} — {r.endDate ? formatDate(r.endDate) : "Тодорхойгүй хугацаагаар"}
                  </span>
                  {r.percentage != null && (
                    <StatusBadge variant="info" label={`${r.percentage}%`} />
                  )}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                  {r.diseaseName    && <span>Өвчин: {r.diseaseName}</span>}
                  {r.diseaseCode    && <span>Код: {r.diseaseCode}</span>}
                  {r.documentNumber && <span>Дугаар: {r.documentNumber}</span>}
                </div>
              </div>
              {canWrite && (
                <div className="flex shrink-0 gap-1">
                  <button onClick={() => openEdit(r)} className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => setDeleteId(r.id)} className="rounded p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={v => { if (!v) setOpen(false); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? "Бүртгэл засах" : "Бүртгэл нэмэх"}</DialogTitle>
            <DialogDescription>Хөдөлмөрийн чадвар алдалтын шийдвэрийн мэдээлэл</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Эхлэх огноо <span className="text-destructive">*</span></Label>
                <Input type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Дуусах огноо</Label>
                <Input
                  type="date"
                  value={form.endDate}
                  disabled={form.indefinite}
                  onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="indefinite"
                checked={form.indefinite}
                onCheckedChange={v => setForm(f => ({ ...f, indefinite: !!v, endDate: v ? "" : f.endDate }))}
              />
              <Label htmlFor="indefinite" className="text-sm font-normal">
                Тодорхойгүй хугацаагаар (дуусах огноогүй)
              </Label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Чадвар алдалтын хувь</Label>
                <Input
                  type="number" min={1} max={100}
                  value={form.percentage}
                  onChange={e => setForm(f => ({ ...f, percentage: e.target.value }))}
                  placeholder="1–100"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Шийдвэрийн дугаар</Label>
                <Input value={form.documentNumber} onChange={e => setForm(f => ({ ...f, documentNumber: e.target.value }))} placeholder="Дугаар" className="font-mono" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Өвчний нэр</Label>
              <Input value={form.diseaseName} onChange={e => setForm(f => ({ ...f, diseaseName: e.target.value }))} placeholder="Өвчний нэр (санал болгомол)" />
            </div>
            <div className="space-y-1.5">
              <Label>Онош / өвчний код</Label>
              <Input value={form.diseaseCode} onChange={e => setForm(f => ({ ...f, diseaseCode: e.target.value }))} placeholder="ХӨСҮТ-ийн код (санал болгомол)" className="font-mono" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Цуцлах</Button>
            <Button onClick={handleSave} disabled={pending || !form.startDate}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Хадгалах
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={v => { if (!v) setDeleteId(null); }}
        title="Устгах уу?"
        description="Энэ хөдөлмөрийн чадвар алдалтын бүртгэлийг устгах уу?"
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={async () => { if (deleteId) { await handleDelete(deleteId); } }}
      />
    </div>
  );
}

// ── Main ExtraTab ─────────────────────────────────────────────

export function ExtraTab({ profileId, canWrite, military, awards, works, disabilityRecords = [], isOwnProfile, pendingRequests = [] }: Props) {
  return (
    <div className="space-y-5">
      {/* Хөдөлмөрийн чадвар алдалт — зөвхөн ХН (эмнэлгийн мэдээлэл, self-service байхгүй) */}
      {canWrite && (
        <DisabilitySection
          profileId={profileId}
          canWrite={canWrite}
          records={disabilityRecords}
        />
      )}
      <MilitarySection
        profileId={profileId}
        canWrite={canWrite}
        military={military}
        isOwnProfile={isOwnProfile}
        pendingRequests={pendingRequests}
      />
      <AwardsSection
        profileId={profileId}
        canWrite={canWrite}
        awards={awards}
        isOwnProfile={isOwnProfile}
        pendingRequests={pendingRequests}
      />
      <WorksSection
        profileId={profileId}
        canWrite={canWrite}
        works={works}
        isOwnProfile={isOwnProfile}
        pendingRequests={pendingRequests}
      />
    </div>
  );
}
