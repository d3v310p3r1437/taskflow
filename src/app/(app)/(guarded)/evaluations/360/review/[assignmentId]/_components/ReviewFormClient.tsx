"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Send, AlertCircle, EyeOff, CheckCircle2 } from "lucide-react";
import { submitReview } from "@/server/actions/review-take";
import type { ReviewForm } from "@/server/actions/review-take";
import { REVIEW_RELATIONSHIP_LABELS } from "@/db/schema/review360";
import type { ReviewAnswerInput } from "@/lib/validators/review";

interface Props {
  form: ReviewForm;
}

export function ReviewFormClient({ form }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [scores, setScores] = useState<Record<string, number | null>>(
    () => Object.fromEntries(form.competencies.map((c) => [c.id, c.score])),
  );
  const [strengths, setStrengths] = useState(form.strengths ?? "");
  const [improvements, setImprovements] = useState(form.improvements ?? "");
  const [errors, setErrors] = useState<Record<string, boolean>>({});

  const scale = Array.from(
    { length: form.scoreMax - form.scoreMin + 1 },
    (_, i) => form.scoreMin + i,
  );

  function setScore(compId: string, v: number) {
    setScores((prev) => ({ ...prev, [compId]: v }));
    setErrors((prev) => ({ ...prev, [compId]: false }));
  }

  function handleSubmit() {
    const nextErrors: Record<string, boolean> = {};
    for (const c of form.competencies) {
      if (scores[c.id] == null) nextErrors[c.id] = true;
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      toast.error("Бүх ур чадварт оноо өгнө үү.");
      return;
    }

    const answers: ReviewAnswerInput[] = form.competencies.map((c) => ({
      competencyId: c.id,
      score:        scores[c.id]!,
    }));

    start(async () => {
      const res = await submitReview(form.assignmentId, {
        answers,
        strengths:    strengths.trim() || undefined,
        improvements: improvements.trim() || undefined,
      });
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(form.status === "submitted" ? "Санал шинэчлэгдлээ." : "Санал хадгалагдлаа.");
      router.push("/evaluations/360/my");
      router.refresh();
    });
  }

  return (
    <div className="max-w-2xl space-y-6">
      <Link href="/evaluations/360/my" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Миний үнэлэх санал
      </Link>

      {/* Header */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <span className="inline-flex items-center rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
            {REVIEW_RELATIONSHIP_LABELS[form.relationship]}
          </span>
          {form.status === "submitted" && (
            <span className="inline-flex items-center gap-1 rounded bg-green-100 px-1.5 py-0.5 text-[11px] font-medium text-green-700 dark:bg-green-950 dark:text-green-400">
              <CheckCircle2 className="h-3 w-3" /> Өгсөн
            </span>
          )}
        </div>
        <h1 className="text-lg font-semibold text-foreground">{form.subjectName}-г үнэлэх</h1>
        <p className="text-sm text-muted-foreground mt-1">{form.cycleTitle}</p>
        <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1.5">
          <EyeOff className="h-3.5 w-3.5" />
          {form.relationship === "manager"
            ? "Та удирдлагын хувиар үнэлж байна: таны санал НЭРТЭЙ харагдана (удирдлагын бүлэг нэг хүнээс бүрддэг)."
            : form.relationship === "self"
              ? "Өөрийн үнэлгээ — бусдын саналтай харьцуулж харагдана."
              : "Таны санал нэр нууцаар цуглуулагдана. Бүлэгт дор хаяж 3 санал ирсэн үед л нэгдсэн дунджаар харагдана."}
        </p>
      </div>

      {/* Competencies */}
      {form.competencies.map((c, i) => (
        <div
          key={c.id}
          className={`rounded-xl border bg-card p-5 shadow-sm ${errors[c.id] ? "border-destructive" : "border-border"}`}
        >
          <p className="text-sm font-medium text-foreground">
            <span className="text-muted-foreground mr-1.5">{i + 1}.</span>
            {c.name}
            <span className="text-destructive ml-1">*</span>
          </p>
          {c.description && <p className="text-xs text-muted-foreground mt-1">{c.description}</p>}

          <div className="mt-3 flex flex-wrap gap-2">
            {scale.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setScore(c.id, v)}
                className={`h-10 w-10 rounded-lg border text-sm font-medium transition-colors ${
                  scores[c.id] === v
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-foreground hover:bg-muted/40"
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <div className="flex justify-between text-xs text-muted-foreground mt-2">
            <span>Хамгийн бага ({form.scoreMin})</span>
            <span>Хамгийн өндөр ({form.scoreMax})</span>
          </div>

          {errors[c.id] && (
            <p className="text-xs text-destructive mt-2 flex items-center gap-1">
              <AlertCircle className="h-3 w-3" /> Энэ ур чадварт оноо өгнө үү.
            </p>
          )}
        </div>
      ))}

      {/* Open text */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
        <div>
          <label className="text-sm font-medium text-foreground">Давуу тал <span className="text-muted-foreground font-normal">(заавал биш)</span></label>
          <textarea
            value={strengths}
            onChange={(e) => setStrengths(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Энэ ажилтны давуу тал, сайн хийдэг зүйл..."
            className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
        <div>
          <label className="text-sm font-medium text-foreground">Сайжруулах тал <span className="text-muted-foreground font-normal">(заавал биш)</span></label>
          <textarea
            value={improvements}
            onChange={(e) => setImprovements(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Илүү сайжруулах боломжтой зүйл..."
            className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
      </div>

      {/* Submit */}
      <div className="flex justify-end">
        <button
          onClick={handleSubmit}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          {isPending ? "Хадгалж байна..." : form.status === "submitted" ? "Санал шинэчлэх" : "Илгээх"}
        </button>
      </div>
    </div>
  );
}
