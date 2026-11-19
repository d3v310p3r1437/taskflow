"use client";

import { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft, Plus, Check, X, Loader2, Trash2, Play, Sparkles, ChevronDown,
  BarChart3, Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import {
  addReviewSubjects, removeReviewSubject, setReviewers, startReviewCycle,
  closeReviewCycle, getReviewerSuggestions,
} from "@/server/actions/review-cycles";
import type {
  ReviewCycleDetail, ReviewSubjectItem, ReviewUserOption,
} from "@/server/actions/review-cycles";
import {
  REVIEW_CYCLE_STATUS_LABELS, REVIEW_RELATIONSHIP_LABELS,
  REVIEW_PEER_MIN, REVIEW_PEER_MAX,
  type ReviewCycleStatus, type ReviewRelationship,
} from "@/db/schema/review360";
import { formatDate } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

interface Props {
  cycle:             ReviewCycleDetail;
  orgUsers:          ReviewUserOption[];   // бүтэн roster — reviewer сонгох (дурын ажилтан)
  subjectCandidates: ReviewUserOption[];   // scope-оор шүүсэн — subject нэмэх
}

const STATUS_STYLE: Record<ReviewCycleStatus, string> = {
  draft:  "bg-muted text-muted-foreground",
  active: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400",
  closed: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400",
};

// Томилж болох relationship-ууд (self автомат тул хасна)
const ASSIGNABLE: Exclude<ReviewRelationship, "self">[] = ["manager", "peer", "report"];

// ── MultiSelect (survey audience picker хэв маяг) ──────────────
function MultiSelect({
  options, value, onChange, placeholder,
}: {
  options: ReviewUserOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.filter((o) => value.includes(o.id));

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  return (
    <div className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((o) => !o); } }}
        className="flex min-h-9 w-full cursor-pointer items-center justify-between rounded-md border border-input bg-background px-3 py-1.5 text-sm hover:bg-muted/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
      >
        <span className="flex min-w-0 flex-1 flex-wrap gap-1">
          {selected.length === 0 ? (
            <span className="text-muted-foreground">{placeholder}</span>
          ) : (
            selected.map((o) => (
              <span key={o.id} className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
                {o.label}
                <button type="button" onClick={(e) => { e.stopPropagation(); toggle(o.id); }} className="text-primary/70 hover:text-primary">
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))
          )}
        </span>
        <ChevronDown className={cn("ml-2 h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </div>

      {open && (
        <div className="absolute z-50 mt-1 max-h-56 w-full overflow-auto rounded-md border border-border bg-card shadow-md">
          {options.length === 0 ? (
            <p className="p-3 text-center text-xs text-muted-foreground">Өгөгдөл байхгүй</p>
          ) : (
            options.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => toggle(o.id)}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted"
              >
                <span className={cn(
                  "flex h-4 w-4 shrink-0 items-center justify-center rounded border border-input",
                  value.includes(o.id) && "border-primary bg-primary text-primary-foreground",
                )}>
                  {value.includes(o.id) && <Check className="h-3 w-3" />}
                </span>
                <span className="min-w-0 truncate">{o.label}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ── Reviewer editor (нэг subject + нэг relationship) ──────────
function ReviewerEditor({
  subjectId, subjectUserId, relationship, current, orgUsers, cycleStatus, onClose,
}: {
  subjectId: string;
  subjectUserId: string;
  relationship: Exclude<ReviewRelationship, "self">;
  current: string[];
  orgUsers: ReviewUserOption[];
  cycleStatus: ReviewCycleStatus;
  onClose: () => void;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(current);
  const [suggestions, setSuggestions] = useState<ReviewUserOption[]>([]);
  const [loadingSug, setLoadingSug] = useState(true);
  const [isPending, startTransition] = useTransition();

  // subject өөрөө үнэлэгч болохгүй — жагсаалтаас хасна
  const pickable = orgUsers.filter((u) => u.id !== subjectUserId);

  useEffect(() => {
    let alive = true;
    if (relationship === "peer") { setLoadingSug(false); return; }
    (async () => {
      const res = await getReviewerSuggestions(subjectId);
      if (!alive) return;
      if (res.ok) {
        setSuggestions(relationship === "manager" ? res.data.managers : res.data.reports);
      }
      setLoadingSug(false);
    })();
    return () => { alive = false; };
  }, [subjectId, relationship]);

  function addSuggestion(id: string) {
    setSelected((prev) => prev.includes(id) ? prev : [...prev, id]);
  }

  function save() {
    startTransition(async () => {
      const res = await setReviewers(subjectId, relationship, selected);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Үнэлэгч хадгалагдлаа.");
      router.refresh();
      onClose();
    });
  }

  const availSuggestions = suggestions.filter((s) => !selected.includes(s.id));

  return (
    <div className="mt-2 rounded-lg border border-border bg-muted/30 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold">{REVIEW_RELATIONSHIP_LABELS[relationship]} — үнэлэгч сонгох</p>
        {relationship === "peer" && (
          <span className="text-[11px] text-muted-foreground">{REVIEW_PEER_MIN}–{REVIEW_PEER_MAX} хүн</span>
        )}
      </div>

      {cycleStatus === "active" && (
        <p className="text-[11px] text-amber-600 dark:text-amber-500">
          Идэвхтэй мөчлөг — зөвхөн нэмэх боломжтой (хасах боломжгүй).
        </p>
      )}

      <MultiSelect options={pickable} value={selected} onChange={setSelected} placeholder="Ажилтан сонгох..." />

      {/* Авто-санал (manager/report) */}
      {relationship !== "peer" && (
        <div className="space-y-1">
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Sparkles className="h-3 w-3" /> Санал болгосон
          </p>
          {loadingSug ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
          ) : availSuggestions.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">Санал алга — гараар сонгоно уу.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {availSuggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => addSuggestion(s.id)}
                  className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors"
                >
                  + {s.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex gap-2 justify-end pt-1">
        <Button variant="outline" size="sm" onClick={onClose} disabled={isPending}>
          <X className="h-3.5 w-3.5 mr-1" /> Болих
        </Button>
        <Button size="sm" onClick={save} disabled={isPending}>
          {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Check className="h-3.5 w-3.5 mr-1" />}
          Хадгалах
        </Button>
      </div>
    </div>
  );
}

// ── Subject card ──────────────────────────────────────────────
function SubjectCard({
  subject, orgUsers, cycleStatus, canMutate, openEditor, setOpenEditor, onRemove,
}: {
  subject: ReviewSubjectItem;
  orgUsers: ReviewUserOption[];
  cycleStatus: ReviewCycleStatus;
  canMutate: boolean;
  openEditor: string | null;
  setOpenEditor: (key: string | null) => void;
  onRemove: (subjectId: string) => void;
}) {
  const byRel = (rel: ReviewRelationship) => subject.assignments.filter((a) => a.relationship === rel);

  // Ахиц — self-ээс бусад үнэлэгчийн өгсөн/нийт (self нь subject өөрөө).
  // R360-002: progress comes as per-group counts (who in an anonymous group submitted is not sent)
  const reviewers = subject.assignments.filter((a) => a.relationship !== "self");
  const submitted = subject.progress.reduce((s, g) => s + g.submitted, 0);

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{subject.lastName} {subject.firstName}</p>
        {cycleStatus === "draft" ? (
          canMutate ? (
            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => onRemove(subject.subjectId)} title="Хасах">
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted-foreground tabular-nums">{submitted}/{reviewers.length} өгсөн</span>
            {/* R360-001: results open only after the cycle closes */}
            {cycleStatus === "closed" && (
              <Link
                href={`/evaluations/360/result/${subject.subjectId}`}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-primary hover:bg-muted"
              >
                <BarChart3 className="h-3 w-3" /> Үр дүн
              </Link>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {/* Self — read-only */}
        <div className="rounded-lg border border-dashed border-border p-2.5">
          <p className="text-[11px] font-medium text-muted-foreground mb-1">{REVIEW_RELATIONSHIP_LABELS.self}</p>
          <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-xs">
            {subject.lastName} {subject.firstName} <span className="ml-1 text-muted-foreground">(өөрөө)</span>
          </span>
        </div>

        {/* Assignable relationships */}
        {ASSIGNABLE.map((rel) => {
          const rows = byRel(rel);
          const key = `${subject.subjectId}:${rel}`;
          const isOpen = openEditor === key;
          const editable = cycleStatus !== "closed";
          return (
            <div key={rel} className="rounded-lg border border-border p-2.5">
              <div className="flex items-center justify-between mb-1">
                <p className="text-[11px] font-medium text-muted-foreground">{REVIEW_RELATIONSHIP_LABELS[rel]}</p>
                {editable && !isOpen && (
                  <button type="button" onClick={() => setOpenEditor(key)} className="text-[11px] text-primary hover:underline">
                    {rows.length > 0 ? "Засах" : "Томилох"}
                  </button>
                )}
              </div>
              {rows.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">Томилоогүй</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {rows.map((a) => (
                    <span key={a.id} className="inline-flex items-center rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
                      {a.lastName} {a.firstName}
                    </span>
                  ))}
                </div>
              )}
              {isOpen && (
                <ReviewerEditor
                  subjectId={subject.subjectId}
                  subjectUserId={subject.subjectUserId}
                  relationship={rel}
                  current={rows.map((a) => a.reviewerUserId)}
                  orgUsers={orgUsers}
                  cycleStatus={cycleStatus}
                  onClose={() => setOpenEditor(null)}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────
export function ReviewCycleDetailClient({ cycle, orgUsers, subjectCandidates }: Props) {
  const router = useRouter();
  const [addIds, setAddIds] = useState<string[]>([]);
  const [openEditor, setOpenEditor] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [confirmStart, setConfirmStart] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [isPending, startTransition] = useTransition();

  const subjectUserIds = new Set(cycle.subjects.map((s) => s.subjectUserId));
  const addable = subjectCandidates.filter((u) => !subjectUserIds.has(u.id));

  function handleAddSubjects() {
    if (addIds.length === 0) { toast.error("Ажилтан сонгоно уу."); return; }
    startTransition(async () => {
      const res = await addReviewSubjects(cycle.id, addIds);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`${res.data.added} ажилтан нэмэгдлээ.`);
      setAddIds([]);
      router.refresh();
    });
  }

  function handleRemove(subjectId: string) {
    startTransition(async () => {
      const res = await removeReviewSubject(subjectId);
      if (!res.ok) { toast.error(res.error); setRemoveId(null); return; }
      toast.success("Ажилтан хасагдлаа.");
      setRemoveId(null);
      router.refresh();
    });
  }

  function handleStart() {
    startTransition(async () => {
      const res = await startReviewCycle(cycle.id);
      if (!res.ok) { toast.error(res.error); setConfirmStart(false); return; }
      toast.success("Мөчлөг идэвхжлээ.");
      if (res.data?.warning) toast.warning(res.data.warning, { duration: 10_000 });
      setConfirmStart(false);
      router.refresh();
    });
  }

  function handleClose() {
    startTransition(async () => {
      const res = await closeReviewCycle(cycle.id);
      if (!res.ok) { toast.error(res.error); setConfirmClose(false); return; }
      toast.success("Мөчлөг хаагдлаа.");
      setConfirmClose(false);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <Link href="/evaluations/360" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> 360° мөчлөгүүд
      </Link>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground">{cycle.title}</h1>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_STYLE[cycle.status])}>
              {REVIEW_CYCLE_STATUS_LABELS[cycle.status]}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDate(cycle.periodStart)} – {formatDate(cycle.periodEnd)} · Нэр хамгаалах босго: {cycle.minResponses}
          </p>
        </div>
        {cycle.canMutate && cycle.status === "draft" && (
          <Button onClick={() => setConfirmStart(true)} disabled={isPending} className="gap-1.5">
            <Play className="h-4 w-4" /> Мөчлөг эхлүүлэх
          </Button>
        )}
        {cycle.canMutate && cycle.status === "active" && (
          <Button variant="outline" onClick={() => setConfirmClose(true)} disabled={isPending} className="gap-1.5">
            <Lock className="h-4 w-4" /> Мөчлөг хаах
          </Button>
        )}
      </div>

      {/* Add subjects */}
      {cycle.canMutate && cycle.status !== "closed" && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-2">
          <p className="text-sm font-semibold">Үнэлэгдэх ажилтан нэмэх</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <div className="flex-1">
              <MultiSelect options={addable} value={addIds} onChange={setAddIds} placeholder="Ажилтан сонгох..." />
            </div>
            <Button size="sm" onClick={handleAddSubjects} disabled={isPending || addIds.length === 0} className="gap-1.5 shrink-0">
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Нэмэх
            </Button>
          </div>
        </div>
      )}

      {/* Subjects */}
      {cycle.subjects.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Үнэлэгдэх ажилтан нэмээгүй байна.
        </div>
      ) : (
        <div className="space-y-3">
          {cycle.subjects.map((s) => (
            <SubjectCard
              key={s.subjectId}
              subject={s}
              orgUsers={orgUsers}
              cycleStatus={cycle.status}
              canMutate={cycle.canMutate}
              openEditor={openEditor}
              setOpenEditor={setOpenEditor}
              onRemove={setRemoveId}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!removeId}
        onOpenChange={(open) => { if (!open) setRemoveId(null); }}
        title="Ажилтныг хасах уу?"
        description="Тухайн ажилтан болон түүнд томилсон бүх үнэлэгч мөчлөгөөс хасагдана."
        confirmLabel="Хасах"
        onConfirm={() => { if (removeId) handleRemove(removeId); }}
      />

      <ConfirmDialog
        open={confirmStart}
        onOpenChange={setConfirmStart}
        title="Мөчлөгийг эхлүүлэх үү?"
        description="Эхэлсэн мөчлөгт үнэлэгч нэмэх боломжтой ч хасах боломжгүй. Бүх үнэлэгчид мэдэгдэл очно."
        confirmLabel="Эхлүүлэх"
        onConfirm={handleStart}
      />

      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Мөчлөгийг хаах уу?"
        description="Хаагдсан мөчлөгт санал өгөх/засах боломжгүй болно. Үр дүн харагдсан хэвээр үлдэнэ."
        confirmLabel="Хаах"
        onConfirm={handleClose}
      />
    </div>
  );
}
