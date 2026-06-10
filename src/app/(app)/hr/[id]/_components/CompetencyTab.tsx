"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, Brain, Languages, Loader2, Clock } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared";
import {
  upsertCompetency, upsertLanguage, deleteLanguage,
} from "@/server/actions/employee-details";
import { requestEntityChange } from "@/server/actions/employee-change-requests";
import type { PendingRequestRef } from "@/server/actions/employee-change-requests";
import type { CompetencyEntry } from "@/server/actions/employee-details";
import {
  COMPETENCY_KEYS, COMPETENCY_LABELS,
  LANGUAGE_LEVELS, LANGUAGE_LEVEL_LABELS,
} from "@/db/schema/employee-details";
import type { CompetencyKey, EmployeeLanguage } from "@/db/schema";

interface Props {
  profileId:       string;
  canWrite:        boolean;
  competencies:    CompetencyEntry[];
  languages:       EmployeeLanguage[];
  isOwnProfile?:   boolean;
  pendingRequests?: PendingRequestRef[];
}

// ── Score bar ─────────────────────────────────────────────────

const SCORE_LABELS: Record<number, string> = {
  1: "Анхан шатны",
  2: "Дунд шатны",
  3: "Өндөр",
  4: "Манлайлагч",
};

const SCORE_COLORS = [
  "",
  "bg-[hsl(0_72%_50%)]",
  "bg-[hsl(38_95%_44%)]",
  "bg-[hsl(142_72%_40%)]",
  "bg-[hsl(214_80%_50%)]",
];

function ScoreBar({ score }: { score: number | null }) {
  const s = score ?? 0;
  return (
    <div className="flex items-center gap-2">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map(i => (
          <div
            key={i}
            className={`h-2 w-6 rounded-full transition-colors ${
              i <= s ? SCORE_COLORS[s] : "bg-muted"
            }`}
          />
        ))}
      </div>
      {score !== null ? (
        <span className="text-xs text-muted-foreground">{SCORE_LABELS[score]}</span>
      ) : (
        <span className="text-xs text-muted-foreground/50">Тогтоогоогүй</span>
      )}
    </div>
  );
}

// ── Competency score dialog ───────────────────────────────────

function CompetencyScoreDialog({
  open, onClose, profileId, competencyKey, currentScore, currentDate,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  competencyKey: CompetencyKey;
  currentScore: number | null;
  currentDate: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const today = new Date().toISOString().split("T")[0];
  const [score, setScore] = useState<string>(currentScore?.toString() ?? "");
  const [assessedDate, setAssessedDate] = useState(currentDate ?? today);

  function handleSubmit() {
    startTransition(async () => {
      const fd = new FormData();
      fd.append("competencyKey", competencyKey);
      fd.append("score", score);
      fd.append("assessedDate", assessedDate);

      const result = await upsertCompetency(profileId, fd);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Чадамжийн оноо хадгалагдлаа");
      router.refresh();
      onClose();
    });
  }

  return (
    <Dialog open={open} onOpenChange={v => !isPending && !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-base">{COMPETENCY_LABELS[competencyKey]}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>Оноо (1–4)</Label>
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setScore(n.toString())}
                  className={`flex flex-col items-center rounded-lg border py-3 px-2 text-xs font-medium transition-colors ${
                    score === n.toString()
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-muted-foreground hover:border-primary/50"
                  }`}
                >
                  <span className="text-lg font-bold">{n}</span>
                  <span className="text-[10px] text-center leading-tight mt-0.5">{SCORE_LABELS[n]}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Үнэлсэн огноо</Label>
            <Input
              type="date"
              value={assessedDate}
              onChange={e => setAssessedDate(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isPending}>Цуцлах</Button>
          <Button onClick={handleSubmit} disabled={isPending || !score}>
            {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
            Хадгалах
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Language level badge ──────────────────────────────────────

function LevelBadge({ level }: { level: string | null | undefined }) {
  if (!level) return <span className="text-xs text-muted-foreground/50">—</span>;
  const label = LANGUAGE_LEVEL_LABELS[level as keyof typeof LANGUAGE_LEVEL_LABELS] ?? level;
  const styles: Record<string, string> = {
    beginner:     "bg-muted text-muted-foreground",
    intermediate: "bg-[hsl(214_95%_93%)] text-[hsl(214_80%_35%)] dark:bg-[hsl(214_40%_18%)] dark:text-[hsl(214_70%_65%)]",
    advanced:     "bg-[hsl(142_76%_93%)] text-[hsl(142_72%_29%)] dark:bg-[hsl(142_40%_18%)] dark:text-[hsl(142_60%_60%)]",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${styles[level] ?? "bg-muted text-muted-foreground"}`}>
      {label}
    </span>
  );
}

// ── Language dialog ───────────────────────────────────────────

type LangFields = {
  id?: string;
  language: string;
  listening: string;
  speaking: string;
  reading: string;
  writing: string;
  examName: string;
  examScore: string;
  examDate: string;
};

const emptyLang = (): LangFields => ({
  language: "", listening: "", speaking: "", reading: "", writing: "",
  examName: "", examScore: "", examDate: "",
});

function LanguageDialog({
  open, onClose, profileId, initial, isOwnProfile,
}: {
  open:          boolean;
  onClose:       () => void;
  profileId:     string;
  initial?:      EmployeeLanguage | null;
  isOwnProfile?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fields, setFields] = useState<LangFields>(() =>
    initial
      ? {
          id: initial.id,
          language: initial.language,
          listening: initial.listening ?? "",
          speaking: initial.speaking ?? "",
          reading: initial.reading ?? "",
          writing: initial.writing ?? "",
          examName: initial.examName ?? "",
          examScore: initial.examScore ?? "",
          examDate: initial.examDate ?? "",
        }
      : emptyLang()
  );

  function set<K extends keyof LangFields>(k: K, v: string) {
    setFields(f => ({ ...f, [k]: v }));
  }

  function handleSubmit() {
    startTransition(async () => {
      if (isOwnProfile) {
        // Route through change request
        const action = fields.id ? "update" : "add";
        const payload: Record<string, string | null> = {
          language:  fields.language  || null,
          listening: fields.listening || null,
          speaking:  fields.speaking  || null,
          reading:   fields.reading   || null,
          writing:   fields.writing   || null,
          examName:  fields.examName  || null,
          examScore: fields.examScore || null,
          examDate:  fields.examDate  || null,
        };
        const result = await requestEntityChange("language", action, fields.id ?? null, payload);
        if (!result.ok) { toast.error(result.error); return; }
        toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ.");
        router.refresh();
        onClose();
      } else {
        // HR direct upsert
        const fd = new FormData();
        if (fields.id) fd.append("id", fields.id);
        Object.entries(fields).forEach(([k, v]) => { if (k !== "id") fd.append(k, v as string); });
        const result = await upsertLanguage(profileId, fd);
        if (!result.ok) { toast.error(result.error); return; }
        toast.success(fields.id ? "Хэл шинэчлэгдлээ" : "Хэл нэмэгдлээ");
        router.refresh();
        onClose();
      }
    });
  }

  const levelSelect = (key: keyof Pick<LangFields, "listening" | "speaking" | "reading" | "writing">, label: string) => (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Select value={fields[key]} onValueChange={v => set(key, v)}>
        <SelectTrigger className="h-9">
          <SelectValue placeholder="—" />
        </SelectTrigger>
        <SelectContent>
          {LANGUAGE_LEVELS.map(l => (
            <SelectItem key={l} value={l}>{LANGUAGE_LEVEL_LABELS[l]}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={v => !isPending && !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{fields.id ? "Хэл засах" : "Хэл нэмэх"}</DialogTitle>
        </DialogHeader>

        {isOwnProfile && (
          <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-3 py-2">
            Өөрчлөлт нь HR батласны дараа хэрэгжинэ.
          </p>
        )}

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Хэлний нэр <span className="text-destructive">*</span></Label>
            <Input value={fields.language} onChange={e => set("language", e.target.value)} placeholder="Англи хэл, Орос хэл..." />
          </div>

          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">Эзэмшлийн түвшин</p>
            <div className="grid grid-cols-4 gap-2">
              {levelSelect("listening", "Сонсох")}
              {levelSelect("speaking", "Ярих")}
              {levelSelect("reading", "Унших")}
              {levelSelect("writing", "Бичих")}
            </div>
          </div>

          <div className="border-t border-border pt-4">
            <p className="text-xs font-medium text-muted-foreground mb-3">Шалгалтын мэдээлэл (заавал биш)</p>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Шалгалтын нэр</Label>
                <Input value={fields.examName} onChange={e => set("examName", e.target.value)} placeholder="IELTS, TOEFL..." className="h-9" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Оноо / Зэрэг</Label>
                <Input value={fields.examScore} onChange={e => set("examScore", e.target.value)} placeholder="7.5, B2..." className="h-9" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Огноо</Label>
                <Input type="date" value={fields.examDate} onChange={e => set("examDate", e.target.value)} className="h-9" />
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isPending}>Цуцлах</Button>
          <Button onClick={handleSubmit} disabled={isPending || !fields.language.trim()}>
            {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
            {isOwnProfile ? "Хүсэлт илгээх" : "Хадгалах"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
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

// ── Main tab ──────────────────────────────────────────────────

export function CompetencyTab({ profileId, canWrite, competencies, languages, isOwnProfile, pendingRequests = [] }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Whether there's a pending request for a specific language record
  const hasLangPending = (langId: string) =>
    pendingRequests.some(r => r.entityType === "language" && r.targetId === langId);
  // Any pending "add language" request
  const hasPendingAddLang = pendingRequests.some(r => r.entityType === "language" && r.action === "add");

  const [scoreDialog, setScoreDialog] = useState<{
    open: boolean;
    key: CompetencyKey;
    score: number | null;
    date: string | null;
  } | null>(null);

  const [langDialog, setLangDialog] = useState<{ open: boolean; item?: EmployeeLanguage | null }>({ open: false });
  const [deleteLangTarget, setDeleteLangTarget] = useState<string | null>(null);

  function handleDeleteLang() {
    if (!deleteLangTarget) return Promise.resolve();
    return new Promise<void>(resolve => {
      startTransition(async () => {
        if (isOwnProfile) {
          const result = await requestEntityChange("language", "delete", deleteLangTarget, {});
          if (!result.ok) toast.error(result.error);
          else { toast.success("Хүсэлт илгээгдлээ. HR батлахаас хойш хэрэгжинэ."); router.refresh(); }
        } else {
          const result = await deleteLanguage(deleteLangTarget, profileId);
          if (!result.ok) toast.error(result.error);
          else { toast.success("Устгагдлаа"); router.refresh(); }
        }
        setDeleteLangTarget(null);
        resolve();
      });
    });
  }

  // canWrite determines HR edit access; isOwnProfile enables change-request editing
  const showLangEdit = canWrite || isOwnProfile;

  return (
    <div className="space-y-6">
      {/* Чадамж — HR only (canWrite), never change-request */}
      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="flex items-center gap-2 px-5 py-4 border-b border-border">
          <Brain className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold text-foreground">Мэргэшлийн чадамж</h3>
          <span className="text-xs text-muted-foreground">(11 чадамж)</span>
        </div>

        <div className="divide-y divide-border">
          {competencies.map(c => (
            <div key={c.competencyKey} className="flex items-center justify-between px-5 py-3.5 group">
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <span className="text-sm text-foreground w-56 shrink-0">
                  {COMPETENCY_LABELS[c.competencyKey]}
                </span>
                <ScoreBar score={c.score} />
              </div>
              <div className="flex items-center gap-3 ml-3 shrink-0">
                {c.score !== null && (c.assessedByName || c.assessedDate) && (
                  <span className="text-xs text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
                    {c.assessedByName && <span className="font-medium">{c.assessedByName}</span>}
                    {c.assessedByName && c.assessedDate && <span className="mx-1">·</span>}
                    {c.assessedDate && <span>{c.assessedDate}</span>}
                  </span>
                )}
                {canWrite && (
                  <button
                    onClick={() =>
                      setScoreDialog({
                        open: true,
                        key: c.competencyKey,
                        score: c.score,
                        date: c.assessedDate,
                      })
                    }
                    className="opacity-0 group-hover:opacity-100 transition-opacity rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted"
                    title="Оноо тохируулах"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Хэл — canWrite (HR direct) OR isOwnProfile (change request) */}
      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Languages className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">Хэлний чадамж</h3>
            <span className="text-xs text-muted-foreground">({languages.length})</span>
            {hasPendingAddLang && <PendingBadge />}
          </div>
          {showLangEdit && (
            <Button size="sm" variant="outline" onClick={() => setLangDialog({ open: true, item: null })}>
              <Plus className="h-3.5 w-3.5 mr-1" />
              {isOwnProfile ? "Хүсэлт гаргах" : "Нэмэх"}
            </Button>
          )}
        </div>

        {languages.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-muted-foreground">
            Хэлний мэдээлэл бүртгэгдээгүй байна
          </div>
        ) : (
          <div className="divide-y divide-border">
            <div className="grid grid-cols-[1fr_repeat(4,_6rem)_auto] gap-x-3 px-5 py-2 text-xs font-medium text-muted-foreground">
              <span>Хэл</span>
              <span className="text-center">Сонсох</span>
              <span className="text-center">Ярих</span>
              <span className="text-center">Унших</span>
              <span className="text-center">Бичих</span>
              <span />
            </div>
            {languages.map(lang => (
              <div key={lang.id} className="grid grid-cols-[1fr_repeat(4,_6rem)_auto] gap-x-3 items-center px-5 py-3 group">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-foreground">{lang.language}</p>
                    {hasLangPending(lang.id) && <PendingBadge />}
                  </div>
                  {lang.examName && (
                    <p className="text-xs text-muted-foreground">
                      {lang.examName} {lang.examScore ? `· ${lang.examScore}` : ""}
                    </p>
                  )}
                </div>
                <div className="flex justify-center"><LevelBadge level={lang.listening} /></div>
                <div className="flex justify-center"><LevelBadge level={lang.speaking} /></div>
                <div className="flex justify-center"><LevelBadge level={lang.reading} /></div>
                <div className="flex justify-center"><LevelBadge level={lang.writing} /></div>
                {showLangEdit ? (
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => setLangDialog({ open: true, item: lang })}
                      className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteLangTarget(lang.id)}
                      className="rounded p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : <div />}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Dialogs */}
      {scoreDialog && (
        <CompetencyScoreDialog
          open={scoreDialog.open}
          onClose={() => setScoreDialog(null)}
          profileId={profileId}
          competencyKey={scoreDialog.key}
          currentScore={scoreDialog.score}
          currentDate={scoreDialog.date}
        />
      )}
      <LanguageDialog
        key={langDialog.item?.id ?? "new-lang"}
        open={langDialog.open}
        onClose={() => setLangDialog({ open: false })}
        profileId={profileId}
        initial={langDialog.item}
        isOwnProfile={isOwnProfile}
      />
      <ConfirmDialog
        open={!!deleteLangTarget}
        onOpenChange={v => !v && setDeleteLangTarget(null)}
        title={isOwnProfile ? "Устгах хүсэлт илгээх үү?" : "Хэлний бичлэг устгах уу?"}
        description={isOwnProfile ? "HR батласны дараа устгагдана." : undefined}
        onConfirm={handleDeleteLang}
        variant="destructive"
      />
    </div>
  );
}
