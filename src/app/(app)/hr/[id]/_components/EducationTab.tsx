"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, GraduationCap, BookOpen, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog, FileAttachment } from "@/components/shared";
import {
  upsertEducation, deleteEducation, upsertTraining, deleteTraining,
} from "@/server/actions/employee-details";
import {
  EDUCATION_LEVELS, EDUCATION_LEVEL_LABELS,
} from "@/db/schema/employee-details";
import type { EmployeeEducation, EmployeeTraining } from "@/db/schema";

interface Props {
  profileId: string;
  canWrite: boolean;
  educations: EmployeeEducation[];
  trainings: EmployeeTraining[];
}

// ── Education dialog ──────────────────────────────────────────

type EduFields = {
  id?: string;
  level: string;
  country: string;
  schoolName: string;
  major: string;
  enrolledYear: string;
  graduatedYear: string;
  diplomaNo: string;
  hasScholarship: boolean;
  scholarshipType: string;
  thesisTopic: string;
  diplomaFileUrl: string;
};

const emptyEdu = (): EduFields => ({
  level: "", country: "", schoolName: "", major: "",
  enrolledYear: "", graduatedYear: "", diplomaNo: "",
  hasScholarship: false, scholarshipType: "", thesisTopic: "",
  diplomaFileUrl: "",
});

function EducationDialog({
  open, onClose, profileId, initial,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  initial?: EmployeeEducation | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fields, setFields] = useState<EduFields>(() =>
    initial
      ? {
          id: initial.id,
          level: initial.level ?? "",
          country: initial.country ?? "",
          schoolName: initial.schoolName ?? "",
          major: initial.major ?? "",
          enrolledYear: initial.enrolledYear?.toString() ?? "",
          graduatedYear: initial.graduatedYear?.toString() ?? "",
          diplomaNo: initial.diplomaNo ?? "",
          hasScholarship: initial.hasScholarship,
          scholarshipType: initial.scholarshipType ?? "",
          thesisTopic: initial.thesisTopic ?? "",
          diplomaFileUrl: initial.diplomaFileUrl ?? "",
        }
      : emptyEdu()
  );

  function set<K extends keyof EduFields>(k: K, v: EduFields[K]) {
    setFields(f => ({ ...f, [k]: v }));
  }

  function handleSubmit() {
    startTransition(async () => {
      const fd = new FormData();
      if (fields.id) fd.append("id", fields.id);
      fd.append("level", fields.level);
      fd.append("country", fields.country);
      fd.append("schoolName", fields.schoolName);
      fd.append("major", fields.major);
      fd.append("enrolledYear", fields.enrolledYear);
      fd.append("graduatedYear", fields.graduatedYear);
      fd.append("diplomaNo", fields.diplomaNo);
      fd.append("hasScholarship", fields.hasScholarship ? "true" : "false");
      fd.append("scholarshipType", fields.scholarshipType);
      fd.append("thesisTopic", fields.thesisTopic);
      if (fields.diplomaFileUrl) fd.append("diplomaFileUrl", fields.diplomaFileUrl);

      const result = await upsertEducation(profileId, fd);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(fields.id ? "Боловсрол шинэчлэгдлээ" : "Боловсрол нэмэгдлээ");
      router.refresh();
      onClose();
    });
  }

  return (
    <Dialog open={open} onOpenChange={v => !isPending && !v && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{fields.id ? "Боловсрол засах" : "Боловсрол нэмэх"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Боловсролын зэрэг</Label>
            <Select value={fields.level} onValueChange={v => set("level", v)}>
              <SelectTrigger><SelectValue placeholder="Сонгох..." /></SelectTrigger>
              <SelectContent>
                {EDUCATION_LEVELS.map(l => (
                  <SelectItem key={l} value={l}>{EDUCATION_LEVEL_LABELS[l]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Сургуулийн нэр <span className="text-destructive">*</span></Label>
              <Input value={fields.schoolName} onChange={e => set("schoolName", e.target.value)} placeholder="Сургуулийн нэр" />
            </div>
            <div className="space-y-1.5">
              <Label>Улс</Label>
              <Input value={fields.country} onChange={e => set("country", e.target.value)} placeholder="Монгол" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Мэргэжил / Чиглэл</Label>
            <Input value={fields.major} onChange={e => set("major", e.target.value)} placeholder="Мэргэжил" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Элссэн он</Label>
              <Input type="number" value={fields.enrolledYear} onChange={e => set("enrolledYear", e.target.value)} placeholder="2010" />
            </div>
            <div className="space-y-1.5">
              <Label>Төгссөн он</Label>
              <Input type="number" value={fields.graduatedYear} onChange={e => set("graduatedYear", e.target.value)} placeholder="2014" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Дипломын дугаар</Label>
            <Input value={fields.diplomaNo} onChange={e => set("diplomaNo", e.target.value)} placeholder="Дипломын дугаар" />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="edu-scholarship"
              checked={fields.hasScholarship}
              onCheckedChange={v => set("hasScholarship", Boolean(v))}
            />
            <Label htmlFor="edu-scholarship" className="font-normal cursor-pointer">
              Тэтгэлэгтэй суралцсан
            </Label>
          </div>

          {fields.hasScholarship && (
            <div className="space-y-1.5">
              <Label>Тэтгэлгийн төрөл</Label>
              <Input value={fields.scholarshipType} onChange={e => set("scholarshipType", e.target.value)} placeholder="Засгийн газрын тэтгэлэг..." />
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Дипломын ажлын сэдэв</Label>
            <Input value={fields.thesisTopic} onChange={e => set("thesisTopic", e.target.value)} placeholder="Бакалавр/магистр/докторын ажлын сэдэв" />
          </div>

          <div className="space-y-1.5">
            <Label>Дипломын файл</Label>
            <FileAttachment
              value={fields.diplomaFileUrl || null}
              onChange={url => set("diplomaFileUrl", url ?? "")}
              folder="hr-docs"
              label="Диплом хавсаргах"
            />
          </div>
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isPending}>Цуцлах</Button>
          <Button onClick={handleSubmit} disabled={isPending || !fields.schoolName.trim()}>
            {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
            Хадгалах
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Training dialog ───────────────────────────────────────────

type TrainFields = {
  id?: string;
  trainingName: string;
  institution: string;
  year: string;
  duration: string;
  certificateNo: string;
  hasScholarship: boolean;
  scholarshipType: string;
  certificateFileUrl: string;
};

const emptyTrain = (): TrainFields => ({
  trainingName: "", institution: "", year: "", duration: "",
  certificateNo: "", hasScholarship: false, scholarshipType: "",
  certificateFileUrl: "",
});

function TrainingDialog({
  open, onClose, profileId, initial,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  initial?: EmployeeTraining | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fields, setFields] = useState<TrainFields>(() =>
    initial
      ? {
          id: initial.id,
          trainingName: initial.trainingName,
          institution: initial.institution ?? "",
          year: initial.year?.toString() ?? "",
          duration: initial.duration ?? "",
          certificateNo: initial.certificateNo ?? "",
          hasScholarship: initial.hasScholarship,
          scholarshipType: initial.scholarshipType ?? "",
          certificateFileUrl: initial.certificateFileUrl ?? "",
        }
      : emptyTrain()
  );

  function set<K extends keyof TrainFields>(k: K, v: TrainFields[K]) {
    setFields(f => ({ ...f, [k]: v }));
  }

  function handleSubmit() {
    startTransition(async () => {
      const fd = new FormData();
      if (fields.id) fd.append("id", fields.id);
      fd.append("trainingName", fields.trainingName);
      fd.append("institution", fields.institution);
      fd.append("year", fields.year);
      fd.append("duration", fields.duration);
      fd.append("certificateNo", fields.certificateNo);
      fd.append("hasScholarship", fields.hasScholarship ? "true" : "false");
      fd.append("scholarshipType", fields.scholarshipType);
      if (fields.certificateFileUrl) fd.append("certificateFileUrl", fields.certificateFileUrl);

      const result = await upsertTraining(profileId, fd);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(fields.id ? "Сургалт шинэчлэгдлээ" : "Сургалт нэмэгдлээ");
      router.refresh();
      onClose();
    });
  }

  return (
    <Dialog open={open} onOpenChange={v => !isPending && !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{fields.id ? "Сургалт засах" : "Сургалт нэмэх"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Сургалтын нэр <span className="text-destructive">*</span></Label>
            <Input value={fields.trainingName} onChange={e => set("trainingName", e.target.value)} placeholder="Сургалтын нэр" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Байгуулга</Label>
              <Input value={fields.institution} onChange={e => set("institution", e.target.value)} placeholder="Байгуулгын нэр" />
            </div>
            <div className="space-y-1.5">
              <Label>Он</Label>
              <Input type="number" value={fields.year} onChange={e => set("year", e.target.value)} placeholder="2023" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Хугацаа</Label>
              <Input value={fields.duration} onChange={e => set("duration", e.target.value)} placeholder="3 сар, 40 цаг..." />
            </div>
            <div className="space-y-1.5">
              <Label>Гэрчилгээний дугаар</Label>
              <Input value={fields.certificateNo} onChange={e => set("certificateNo", e.target.value)} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="train-scholarship"
              checked={fields.hasScholarship}
              onCheckedChange={v => set("hasScholarship", Boolean(v))}
            />
            <Label htmlFor="train-scholarship" className="font-normal cursor-pointer">
              Тэтгэлэгтэй хамрагдсан
            </Label>
          </div>

          {fields.hasScholarship && (
            <div className="space-y-1.5">
              <Label>Тэтгэлгийн төрөл</Label>
              <Input value={fields.scholarshipType} onChange={e => set("scholarshipType", e.target.value)} />
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Гэрчилгээний файл</Label>
            <FileAttachment
              value={fields.certificateFileUrl || null}
              onChange={url => set("certificateFileUrl", url ?? "")}
              folder="hr-docs"
              label="Гэрчилгээ хавсаргах"
            />
          </div>
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isPending}>Цуцлах</Button>
          <Button onClick={handleSubmit} disabled={isPending || !fields.trainingName.trim()}>
            {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
            Хадгалах
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main tab ──────────────────────────────────────────────────

export function EducationTab({ profileId, canWrite, educations, trainings }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [eduDialog, setEduDialog] = useState<{ open: boolean; item?: EmployeeEducation | null }>({ open: false });
  const [trainDialog, setTrainDialog] = useState<{ open: boolean; item?: EmployeeTraining | null }>({ open: false });
  const [deleteEduTarget, setDeleteEduTarget] = useState<string | null>(null);
  const [deleteTrainTarget, setDeleteTrainTarget] = useState<string | null>(null);

  function handleDeleteEdu() {
    if (!deleteEduTarget) return Promise.resolve();
    return new Promise<void>(resolve => {
      startTransition(async () => {
        const result = await deleteEducation(deleteEduTarget, profileId);
        if (!result.ok) toast.error(result.error);
        else { toast.success("Устгагдлаа"); router.refresh(); }
        setDeleteEduTarget(null);
        resolve();
      });
    });
  }

  function handleDeleteTrain() {
    if (!deleteTrainTarget) return Promise.resolve();
    return new Promise<void>(resolve => {
      startTransition(async () => {
        const result = await deleteTraining(deleteTrainTarget, profileId);
        if (!result.ok) toast.error(result.error);
        else { toast.success("Устгагдлаа"); router.refresh(); }
        setDeleteTrainTarget(null);
        resolve();
      });
    });
  }

  const levelBadge = (level: string | null) => {
    if (!level) return null;
    const label = EDUCATION_LEVEL_LABELS[level as keyof typeof EDUCATION_LEVEL_LABELS];
    return (
      <span className="inline-flex items-center rounded-full bg-[hsl(214_95%_93%)] text-[hsl(214_80%_35%)] dark:bg-[hsl(214_40%_18%)] dark:text-[hsl(214_70%_65%)] px-2 py-0.5 text-xs font-medium">
        {label ?? level}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Боловсрол */}
      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">Боловсрол</h3>
            <span className="text-xs text-muted-foreground">({educations.length})</span>
          </div>
          {canWrite && (
            <Button size="sm" variant="outline" onClick={() => setEduDialog({ open: true, item: null })}>
              <Plus className="h-3.5 w-3.5 mr-1" />
              Нэмэх
            </Button>
          )}
        </div>

        {educations.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-muted-foreground">
            Боловсролын мэдээлэл бүртгэгдээгүй байна
          </div>
        ) : (
          <div className="divide-y divide-border">
            {educations.map(edu => (
              <div key={edu.id} className="flex items-start justify-between px-5 py-4 group">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {levelBadge(edu.level)}
                    <span className="text-sm font-medium text-foreground">{edu.schoolName}</span>
                  </div>
                  {edu.major && (
                    <p className="text-sm text-muted-foreground">{edu.major}</p>
                  )}
                  <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                    {edu.country && <span>{edu.country}</span>}
                    {(edu.enrolledYear || edu.graduatedYear) && (
                      <span>{edu.enrolledYear ?? "?"} — {edu.graduatedYear ?? "?"}</span>
                    )}
                    {edu.diplomaNo && <span>№ {edu.diplomaNo}</span>}
                    {edu.hasScholarship && (
                      <span className="text-[hsl(32_95%_44%)]">Тэтгэлэгтэй</span>
                    )}
                  </div>
                  {edu.thesisTopic && (
                    <p className="text-xs text-muted-foreground italic">{edu.thesisTopic}</p>
                  )}
                  {edu.diplomaFileUrl && (
                    <FileAttachment value={edu.diplomaFileUrl} onChange={() => {}} folder="hr-docs" canEdit={false} />
                  )}
                </div>
                {canWrite && (
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-3 shrink-0">
                    <button
                      onClick={() => setEduDialog({ open: true, item: edu })}
                      className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteEduTarget(edu.id)}
                      className="rounded p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Сургалт */}
      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">Сургалт</h3>
            <span className="text-xs text-muted-foreground">({trainings.length})</span>
          </div>
          {canWrite && (
            <Button size="sm" variant="outline" onClick={() => setTrainDialog({ open: true, item: null })}>
              <Plus className="h-3.5 w-3.5 mr-1" />
              Нэмэх
            </Button>
          )}
        </div>

        {trainings.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-muted-foreground">
            Сургалтын мэдээлэл бүртгэгдээгүй байна
          </div>
        ) : (
          <div className="divide-y divide-border">
            {trainings.map(tr => (
              <div key={tr.id} className="flex items-start justify-between px-5 py-4 group">
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">{tr.trainingName}</p>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                    {tr.institution && <span>{tr.institution}</span>}
                    {tr.year && <span>{tr.year}</span>}
                    {tr.duration && <span>{tr.duration}</span>}
                    {tr.certificateNo && <span>Гэрч. № {tr.certificateNo}</span>}
                    {tr.hasScholarship && (
                      <span className="text-[hsl(32_95%_44%)]">Тэтгэлэгтэй</span>
                    )}
                  </div>
                  {tr.certificateFileUrl && (
                    <FileAttachment value={tr.certificateFileUrl} onChange={() => {}} folder="hr-docs" canEdit={false} />
                  )}
                </div>
                {canWrite && (
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-3 shrink-0">
                    <button
                      onClick={() => setTrainDialog({ open: true, item: tr })}
                      className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteTrainTarget(tr.id)}
                      className="rounded p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Dialogs */}
      <EducationDialog
        key={eduDialog.item?.id ?? "new-edu"}
        open={eduDialog.open}
        onClose={() => setEduDialog({ open: false })}
        profileId={profileId}
        initial={eduDialog.item}
      />
      <TrainingDialog
        key={trainDialog.item?.id ?? "new-train"}
        open={trainDialog.open}
        onClose={() => setTrainDialog({ open: false })}
        profileId={profileId}
        initial={trainDialog.item}
      />
      <ConfirmDialog
        open={!!deleteEduTarget}
        onOpenChange={v => !v && setDeleteEduTarget(null)}
        title="Боловсролын бичлэг устгах уу?"
        description="Энэ үйлдлийг буцааж болохгүй."
        onConfirm={handleDeleteEdu}
        variant="destructive"
      />
      <ConfirmDialog
        open={!!deleteTrainTarget}
        onOpenChange={v => !v && setDeleteTrainTarget(null)}
        title="Сургалтын бичлэг устгах уу?"
        description="Энэ үйлдлийг буцааж болохгүй."
        onConfirm={handleDeleteTrain}
        variant="destructive"
      />
    </div>
  );
}
