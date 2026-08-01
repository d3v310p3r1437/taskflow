"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { submitLiveAnswer } from "@/server/actions/quiz-live";
import { DifficultyBadge } from "./DifficultyBadge";
import { CategoryBadge } from "./CategoryBadge";

const ANSWER_COLORS = [
  "bg-red-500 hover:bg-red-400 border-red-400",
  "bg-blue-500 hover:bg-blue-400 border-blue-400",
  "bg-yellow-500 hover:bg-yellow-400 border-yellow-400",
  "bg-green-500 hover:bg-green-400 border-green-400",
  "bg-purple-500 hover:bg-purple-400 border-purple-400",
  "bg-orange-500 hover:bg-orange-400 border-orange-400",
] as const;

const ANSWER_SHAPES = ["▲", "◆", "●", "■", "★", "♥"] as const;

interface Answer {
  id:        string;
  text:      string;
  imageUrl:  string | null;
  sortOrder: number;
}

interface Props {
  sessionId:       string;
  questionId:      string;
  questionIndex:   number;
  totalQuestions:  number;
  text:            string;
  imageUrl:        string | null;
  difficulty:      string | null;
  categoryName:    string | null;
  answers:         Answer[];
  durationSeconds: number;
  remainingMs:     number;
  initialAnswerId: string | null;
}

export function QuestionView({
  sessionId, questionId, questionIndex, totalQuestions,
  text, imageUrl, difficulty, categoryName, answers, durationSeconds, remainingMs, initialAnswerId,
}: Props) {
  const [isPending, start] = useTransition();
  const [selectedId, setSelectedId] = useState<string | null>(initialAnswerId);
  const [timeLeft, setTimeLeft] = useState(Math.max(0, Math.round(remainingMs / 1000)));
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Countdown from server-provided remainingMs
  useEffect(() => {
    setTimeLeft(Math.max(0, Math.round(remainingMs / 1000)));
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) { if (timerRef.current) clearInterval(timerRef.current); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [questionId, remainingMs]);

  const isLocked = !!selectedId || timeLeft === 0;
  const progress = durationSeconds > 0 ? timeLeft / durationSeconds : 0;
  const circumference = 2 * Math.PI * 36; // r=36

  function handleAnswer(answerId: string) {
    if (isLocked || isPending) return;
    setSelectedId(answerId);
    start(async () => {
      const res = await submitLiveAnswer(sessionId, questionId, answerId);
      if (!res.ok) {
        setSelectedId(null);
        toast.error(res.error);
      }
    });
  }

  const urgentColor = timeLeft <= 5 ? "text-red-400" : timeLeft <= 10 ? "text-yellow-400" : "text-white";

  return (
    <div className="fixed inset-0 z-40 overflow-hidden bg-gradient-to-br from-violet-950 via-purple-900 to-indigo-950 flex flex-col p-3 gap-3">
      {/* Top bar */}
      <div className="flex items-center justify-between gap-2 text-white/60 text-sm max-w-3xl w-full mx-auto">
        <span className="flex items-center gap-2 min-w-0">
          <span className="shrink-0">{questionIndex + 1} / {totalQuestions}</span>
          <CategoryBadge categoryName={categoryName} />
          <DifficultyBadge difficulty={difficulty} />
        </span>
        {selectedId && (
          <span className="flex items-center gap-1 text-green-400 text-sm font-medium">
            <CheckCircle2 className="h-4 w-4" />
            Хариулт бүртгэгдлээ
          </span>
        )}
        {/* Countdown ring */}
        <div className="relative flex items-center justify-center">
          <svg width="56" height="56" className="-rotate-90">
            <circle cx="28" cy="28" r="22" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="4" />
            <circle
              cx="28" cy="28" r="22" fill="none"
              stroke={timeLeft <= 5 ? "#f87171" : timeLeft <= 10 ? "#facc15" : "#a78bfa"}
              strokeWidth="4"
              strokeDasharray={circumference.toFixed(2)}
              strokeDashoffset={(circumference * (1 - (timeLeft / durationSeconds))).toFixed(2)}
              strokeLinecap="round"
              style={{ transition: "stroke-dashoffset 1s linear" }}
            />
          </svg>
          <span className={`absolute text-base font-bold tabular-nums ${urgentColor}`}>{timeLeft}</span>
        </div>
      </div>

      {/* Question */}
      <div className="max-w-3xl w-full mx-auto rounded-2xl bg-white/10 backdrop-blur border border-white/20 p-4 sm:p-5 text-center shrink-0">
        {imageUrl && (
          <img src={imageUrl} alt="" className="max-h-32 sm:max-h-40 object-contain mx-auto mb-3 rounded-xl" />
        )}
        <p className="text-lg sm:text-xl font-semibold text-white leading-snug">{text}</p>
      </div>

      {/* Answers grid */}
      <div className="max-w-3xl w-full mx-auto grid grid-cols-2 gap-2 sm:gap-3 flex-1 min-h-0">
        {answers.map((answer, i) => {
          const colorClass = ANSWER_COLORS[i % ANSWER_COLORS.length];
          const shape      = ANSWER_SHAPES[i % ANSWER_SHAPES.length];
          const isSelected = selectedId === answer.id;
          const isDimmed   = isLocked && !isSelected;

          return (
            <button
              key={answer.id}
              onClick={() => handleAnswer(answer.id)}
              disabled={isLocked || isPending}
              className={[
                "relative flex items-center gap-2 sm:gap-3 rounded-2xl border-2 p-3 sm:p-4 text-left text-white font-medium transition-all active:scale-95",
                colorClass,
                isSelected ? "ring-4 ring-white ring-offset-2 ring-offset-transparent scale-105" : "",
                isDimmed ? "opacity-40" : "",
                isLocked ? "cursor-default" : "cursor-pointer",
              ].join(" ")}
            >
              <span className="text-2xl shrink-0 opacity-80">{shape}</span>
              <span className="flex-1 leading-snug">{answer.text}</span>
              {isSelected && <CheckCircle2 className="h-5 w-5 shrink-0 text-white" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
