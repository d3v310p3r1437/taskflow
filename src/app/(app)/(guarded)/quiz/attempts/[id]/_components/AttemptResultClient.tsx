"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2, XCircle, Award, ChevronDown, ChevronUp,
  RotateCcw, Home, FileText,
} from "lucide-react";
import { formatDateTime } from "@/lib/utils/format";
import type { AttemptResult, AttemptResultQuestion } from "@/server/actions/quiz-take";
import { CertificateButton } from "./CertificateButton";

interface Props {
  result: AttemptResult;
}

function ScoreRing({ percentage, passed }: { percentage: number; passed: boolean }) {
  const r = 52;
  const circ = 2 * Math.PI * r;
  const dash = (percentage / 100) * circ;

  return (
    <div className="relative inline-flex items-center justify-center">
      <svg width="128" height="128" viewBox="0 0 128 128" className="-rotate-90">
        <circle cx="64" cy="64" r={r} fill="none" strokeWidth="10" className="stroke-muted" />
        <circle
          cx="64" cy="64" r={r}
          fill="none" strokeWidth="10"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          className={passed ? "stroke-green-500" : "stroke-red-500"}
          style={{ transition: "stroke-dasharray 0.6s ease" }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className={`text-2xl font-bold ${passed ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
          {percentage}%
        </span>
        <span className="text-xs text-muted-foreground">оноо</span>
      </div>
    </div>
  );
}

function QuestionReview({ q, index }: { q: AttemptResultQuestion; index: number }) {
  const [open, setOpen] = useState(false);
  const isCorrect = q.isCorrect;

  return (
    <div className={`rounded-xl border ${isCorrect ? "border-green-200 dark:border-green-800" : "border-red-200 dark:border-red-800"}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-3 p-4 text-left"
      >
        <span className="shrink-0">
          {isCorrect
            ? <CheckCircle2 className="h-5 w-5 text-green-500" />
            : <XCircle className="h-5 w-5 text-red-500" />}
        </span>
        <span className="flex-1 text-sm font-medium text-foreground line-clamp-2">{index + 1}. {q.questionText}</span>
        <span className="text-xs text-muted-foreground shrink-0 mr-2">{q.pointsEarned} оноо</span>
        {open ? <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />}
      </button>

      {open && (
        <div className="px-4 pb-4 border-t border-border space-y-2 pt-3">
          {q.questionImageUrl && (
            <img src={q.questionImageUrl} alt="" className="max-h-48 rounded object-contain mb-2" />
          )}
          <div className="space-y-1.5">
            {q.answers.map((a) => {
              const isSelected = q.selectedAnswerId === a.id;
              const isCorrectAns = q.correctAnswerId === a.id;
              return (
                <div
                  key={a.id}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${
                    isCorrectAns
                      ? "bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700"
                      : isSelected && !isCorrectAns
                        ? "bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700"
                        : "border border-transparent"
                  }`}
                >
                  <span className="shrink-0">
                    {isCorrectAns
                      ? <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                      : isSelected
                        ? <XCircle className="h-3.5 w-3.5 text-red-500" />
                        : <span className="h-3.5 w-3.5 block" />}
                  </span>
                  <span className={isSelected ? "font-medium" : ""}>{a.text}</span>
                </div>
              );
            })}
          </div>
          {q.explanation && (
            <p className="text-xs text-muted-foreground mt-2 bg-muted/50 rounded px-3 py-2">
              <span className="font-medium text-foreground">Тайлбар: </span>{q.explanation}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function AttemptResultClient({ result }: Props) {
  return (
    <div className="min-h-screen bg-background pb-16">
      {/* Hero result card */}
      <div className={`border-b ${result.passed ? "bg-green-50/60 dark:bg-green-900/10" : "bg-red-50/60 dark:bg-red-900/10"}`}>
        <div className="mx-auto max-w-2xl px-4 py-10 text-center">
          <p className="text-sm text-muted-foreground mb-1">{result.quizTitle}</p>

          <div className="flex justify-center mb-5">
            <ScoreRing percentage={result.percentage} passed={result.passed} />
          </div>

          <div className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold mb-4 ${
            result.passed
              ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300"
              : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
          }`}>
            {result.passed
              ? <><Award className="h-4 w-4" /> Тэнцлээ!</>
              : <><XCircle className="h-4 w-4" /> Тэнцсэнгүй</>}
          </div>

          <div className="grid grid-cols-3 gap-4 text-center mt-2">
            <div>
              <p className="text-lg font-bold text-foreground">{result.score}/{result.maxScore}</p>
              <p className="text-xs text-muted-foreground">Оноо</p>
            </div>
            <div>
              <p className="text-lg font-bold text-foreground">{result.passThreshold}%</p>
              <p className="text-xs text-muted-foreground">Босго</p>
            </div>
            <div>
              <p className="text-lg font-bold text-foreground">#{result.attemptNumber}</p>
              <p className="text-xs text-muted-foreground">Оролдлого</p>
            </div>
          </div>

          {result.submittedAt && (
            <p className="text-xs text-muted-foreground mt-4">
              {result.status === "expired" ? "Хугацаа дуусч" : "Илгээсэн"}: {formatDateTime(result.submittedAt)}
            </p>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
        {/* Action buttons */}
        <div className="flex flex-wrap gap-3">
          <Link
            href="/quiz"
            className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            <Home className="h-4 w-4" />
            Миний тест
          </Link>

          {result.passed && result.certificateEnabled && (
            <CertificateButton attemptId={result.attemptId} quizTitle={result.quizTitle} />
          )}
        </div>

        {/* Questions review (only when resultVisibility = "answers") */}
        {result.resultVisibility === "answers" && result.questions.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">Асуулт, хариулт хянах</h2>
            </div>
            <div className="space-y-3">
              {result.questions.map((q, i) => (
                <QuestionReview key={q.attemptQuestionId} q={q} index={i} />
              ))}
            </div>
          </div>
        )}

        {result.resultVisibility === "answers_pending" && (
          <div className="rounded-xl border border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
            Зөв хариулт таныг тэнцсэний дараа, эсвэл оролдлого дуусах буюу тестийн хугацаа хаагдсаны дараа харагдана.
          </div>
        )}

        {result.resultVisibility === "score_only" && (
          <div className="rounded-xl border border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
            Энэ тестийн тохиргоогоор зөвхөн оноо харагдана. Хариулт харагдахгүй.
          </div>
        )}
      </div>
    </div>
  );
}
