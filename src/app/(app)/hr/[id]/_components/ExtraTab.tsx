"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, Shield, Medal, BookOpen, Loader2, Clock } from "lucide-react";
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
import { ConfirmDialog, FileAttachment } from "@/components/shared";
import {
  upsertMilitary,
  upsertAward, deleteAward,
  upsertWork, deleteWork,
} from "@/server/actions/employee-extra";
import { requestEntityChange } from "@/server/actions/employee-change-requests";
import type { PendingRequestRef } from "@/server/actions/employee-change-requests";
import {
  AWARD_TYPES, AWARD_TYPE_LABELS,
  WORK_TYPES,  WORK_TYPE_LABELS,
} from "@/db/schema/employee-extra";
import type { EmployeeMilitary, EmployeeAward, EmployeeWork } from "@/db/schema";

interface Props {
  profileId:        string;
  canWrite:         boolean;
  military:         EmployeeMilitary | null;
  awards:           EmployeeAward[];
  works:            EmployeeWork[];
  isOwnProfile?:    boolean;
  pendingRequests?: PendingRequestRef[];
}

// ── Pending badge ─────────────────────────────────────────────

function PendingBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
      <Clock className="h-2.5 w-2.5" />
      Хүлээгдэж буй
    </span>
  );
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
            <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-3 py-2">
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

const AWARD_COLORS: Record<string, string> = {
  tor:         "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  salbur:      "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  baiguullaga: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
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
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${AWARD_COLORS[a.awardType] ?? ""}`}>
                    {AWARD_TYPE_LABELS[a.awardType as keyof typeof AWARD_TYPE_LABELS] ?? a.awardType}
                  </span>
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
            <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-3 py-2">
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
            <div className="grid grid-cols-2 gap-3">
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

const WORK_COLORS: Record<string, string> = {
  nom:      "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
  oguulel:  "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  sudalgaa: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
  busad:    "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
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
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${WORK_COLORS[w.workType] ?? ""}`}>
                    {WORK_TYPE_LABELS[w.workType as keyof typeof WORK_TYPE_LABELS] ?? w.workType}
                  </span>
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
            <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-3 py-2">
              Өөрчлөлт нь HR батласны дараа хэрэгжинэ.
            </p>
          )}

          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label>Гарчиг <span className="text-destructive">*</span></Label>
              <Input value={form.workTitle} onChange={e => setForm(f => ({ ...f, workTitle: e.target.value }))} placeholder="Бүтээлийн гарчиг" />
            </div>
            <div className="grid grid-cols-2 gap-3">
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

// ── Main ExtraTab ─────────────────────────────────────────────

export function ExtraTab({ profileId, canWrite, military, awards, works, isOwnProfile, pendingRequests = [] }: Props) {
  return (
    <div className="space-y-5">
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
