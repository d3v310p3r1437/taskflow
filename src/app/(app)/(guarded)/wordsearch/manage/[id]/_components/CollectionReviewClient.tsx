"use client";

// RM-10: admin view of a word search that is still collecting words — approve/reject each distinct
// word (authors visible here only), then close the collection and generate the grid.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, X, RotateCcw, Grid3x3, Trash2, Users, CalendarClock, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deletePuzzle } from "@/server/actions/wordsearch";
import {
  reviewCollectedWord, closeCollection, type CollectionReview,
} from "@/server/actions/wordsearch-collect";
import { COLLECT_MIN_TOTAL_WORDS, GRID_MIN, GRID_MAX } from "@/lib/wordsearch/collect";
import { WORDSEARCH_LANGUAGE_LABELS } from "@/db/schema/wordsearch";
import { formatDateTime } from "@/lib/utils/format";

const STATUS_LABEL = { pending: "Хүлээгдэж буй", approved: "Зөвшөөрсөн", rejected: "Татгалзсан" } as const;
const STATUS_VARIANT = { pending: "neutral", approved: "success", rejected: "danger" } as const;

function clampInt(value: string, min: number, max: number, fallback: number): number {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

export function CollectionReviewClient({ review, categories }: { review: CollectionReview; categories: string[] }) {
  const router = useRouter();
  const [busyWord, setBusyWord] = useState<string | null>(null);
  const [, startReview] = useTransition();
  const [closing, startClose] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [rows, setRows] = useState(String(review.suggestedGrid.rows));
  const [cols, setCols] = useState(String(review.suggestedGrid.cols));
  const [extra, setExtra] = useState("0");
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const pendingCount = review.groups.filter((g) => g.status === "pending").length;

  function decide(wordNormalized: string, decision: "pending" | "approved" | "rejected") {
    setBusyWord(wordNormalized);
    startReview(async () => {
      const res = await reviewCollectedWord(review.puzzleId, wordNormalized, decision);
      setBusyWord(null);
      if (!res.ok) { toast.error(res.error); return; }
      router.refresh();
    });
  }

  // The suggestion changes as words are approved (router.refresh) — take the latest one on open.
  function openGenerate() {
    setRows(String(review.suggestedGrid.rows));
    setCols(String(review.suggestedGrid.cols));
    setErrors({});
    setGenerateOpen(true);
  }

  function generate() {
    setErrors({});
    const gridRows = clampInt(rows, GRID_MIN, GRID_MAX, review.suggestedGrid.rows);
    const gridCols = clampInt(cols, GRID_MIN, GRID_MAX, review.suggestedGrid.cols);
    const extraCount = clampInt(extra, 0, 100, 0);
    if (review.approvedCount + extraCount < COLLECT_MIN_TOTAL_WORDS) {
      setErrors({ extraCount: `Нийт дор хаяж ${COLLECT_MIN_TOTAL_WORDS} үг хэрэгтэй.` });
      return;
    }
    startClose(async () => {
      const res = await closeCollection({
        puzzleId: review.puzzleId, gridRows, gridCols, extraCount, categories: extraCategories,
      });
      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        toast.error(res.error);
        return;
      }
      toast.success(`Тор үүслээ: ${res.data.placedCount}/${res.data.totalWords} үг багтлаа.`);
      setGenerateOpen(false);
      router.refresh();
    });
  }

  async function handleDelete() {
    const res = await deletePuzzle(review.puzzleId);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success("Устгагдлаа.");
    router.push("/wordsearch/manage");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={review.title}
        breadcrumbs={[
          { label: "Үг олдог удирдах", href: "/wordsearch/manage" },
          { label: review.title },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge variant="warning" label="Үг цуглуулж байна" dot />
            <Button onClick={openGenerate} disabled={!review.open}>
              <Grid3x3 className="h-4 w-4" aria-hidden />
              Цуглуулга хааж тор үүсгэх
            </Button>
            <Button variant="outline" onClick={() => setConfirmDelete(true)} className="text-danger-emphasis">
              <Trash2 className="h-4 w-4" aria-hidden />
              Устгах
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-foreground">
          <Users className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
          Үг илгээсэн: <strong>{review.submitterCount}</strong> хүн
        </div>
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-foreground">
          Зөвшөөрсөн: <strong>{review.approvedCount}</strong> · Хүлээгдэж буй: <strong>{pendingCount}</strong>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-foreground">
          <CalendarClock className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
          {review.collectionClosesAt ? `${formatDateTime(review.collectionClosesAt)} хүртэл` : "Хугацаагүй"}
          <span className="text-muted-foreground">· {WORDSEARCH_LANGUAGE_LABELS[review.language]}</span>
        </div>
      </div>

      {review.groups.length === 0 ? (
        <EmptyState title="Илгээсэн үг алга" description="Хамрагдах ажилтнууд үгээ илгээхэд энд харагдана." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
          <table className="w-full text-sm">
            <caption className="sr-only">Илгээсэн үгс</caption>
            <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Үг</th>
                <th scope="col" className="px-4 py-2 font-medium">Санал болгосон</th>
                <th scope="col" className="px-4 py-2 font-medium">Төлөв</th>
                <th scope="col" className="px-4 py-2 font-medium text-right">Шийдвэр</th>
              </tr>
            </thead>
            <tbody>
              {review.groups.map((g) => {
                const busy = busyWord === g.wordNormalized;
                return (
                  <tr key={g.wordNormalized} className="border-b border-border last:border-0" data-word={g.wordNormalized}>
                    <td className="px-4 py-2 font-medium text-foreground">
                      {g.word}
                      {g.count > 1 && <span className="ml-1 text-xs text-muted-foreground">×{g.count}</span>}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{g.authors.join(", ")}</td>
                    <td className="px-4 py-2">
                      <StatusBadge variant={STATUS_VARIANT[g.status]} label={STATUS_LABEL[g.status]} />
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex justify-end gap-1">
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Хадгалж байна" />
                        ) : g.status === "pending" ? (
                          <>
                            <Button size="sm" variant="outline" disabled={!review.open} onClick={() => decide(g.wordNormalized, "approved")}>
                              <Check className="h-3.5 w-3.5" aria-hidden /> Зөвшөөрөх
                            </Button>
                            <Button size="sm" variant="outline" disabled={!review.open} onClick={() => decide(g.wordNormalized, "rejected")}>
                              <X className="h-3.5 w-3.5" aria-hidden /> Татгалзах
                            </Button>
                          </>
                        ) : (
                          <Button size="sm" variant="ghost" disabled={!review.open} onClick={() => decide(g.wordNormalized, "pending")}>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Буцаах
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={generateOpen} onOpenChange={setGenerateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Тор үүсгэх</DialogTitle>
            <DialogDescription>
              Зөвшөөрсөн {review.approvedCount} үг үгийн санд «Оролцогчдын үг» ангиллаар нэмэгдэж, тор үүснэ. Үүний дараа үг
              илгээх боломж хаагдана.{pendingCount > 0 && ` Шийдвэрлээгүй ${pendingCount} үг орохгүй.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="collect-rows">Мөрийн тоо</Label>
                <Input id="collect-rows" inputMode="numeric" value={rows} onChange={(e) => setRows(e.target.value.replace(/\D/g, ""))} />
                {errors.gridRows && <p className="text-xs text-danger-emphasis">{errors.gridRows}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="collect-cols">Баганын тоо</Label>
                <Input id="collect-cols" inputMode="numeric" value={cols} onChange={(e) => setCols(e.target.value.replace(/\D/g, ""))} />
                {errors.gridCols && <p className="text-xs text-danger-emphasis">{errors.gridCols}</p>}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Санал: {review.suggestedGrid.rows}×{review.suggestedGrid.cols} (зөвшөөрсөн үгийн тоо, уртаар; {GRID_MIN}–{GRID_MAX}).
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="collect-extra">Үгийн сангаас нэмэх үг</Label>
              <Input id="collect-extra" inputMode="numeric" value={extra} onChange={(e) => setExtra(e.target.value.replace(/\D/g, ""))} />
              {errors.extraCount && <p className="text-xs text-danger-emphasis">{errors.extraCount}</p>}
            </div>
            {clampInt(extra, 0, 100, 0) > 0 && categories.length > 0 && (
              <fieldset className="space-y-1">
                <legend className="text-sm font-medium text-foreground">Ангилал (сонгоогүй бол бүгдээс)</legend>
                <div className="max-h-36 overflow-y-auto rounded-md border border-input p-2 space-y-1">
                  {categories.map((c) => (
                    <label key={c} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={extraCategories.includes(c)}
                        onChange={() => setExtraCategories((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))}
                        className="h-4 w-4 rounded border-input accent-primary"
                      />
                      {c}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGenerateOpen(false)}>Болих</Button>
            <Button onClick={generate} disabled={closing}>
              {closing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Тор үүсгэх
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Үг олдог устгах уу?"
        description="Илгээсэн бүх үг хамт устна. Энэ үйлдлийг буцаах боломжгүй."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={handleDelete}
      />
    </div>
  );
}
