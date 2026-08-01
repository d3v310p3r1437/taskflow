import { QUIZ_DIFFICULTY_LABELS, type QuizDifficulty } from "@/db/schema/quiz";

// Асуултын хүндрэлийн өнгө — асуултын сан/тест удирдах хэсгийн ижил
// green/amber/red (success/warning/danger) семантикийг дахин ашиглана.
// Live quiz-ийн бараан gradient дэвсгэрт тохирсон tint хувилбар.
const STYLES: Record<QuizDifficulty, string> = {
  easy:   "bg-green-500/20 text-green-300 border-green-400/40",
  medium: "bg-amber-500/20 text-amber-300 border-amber-400/40",
  hard:   "bg-red-500/20   text-red-300   border-red-400/40",
};

interface Props {
  difficulty: string | null | undefined;
  className?: string;
}

export function DifficultyBadge({ difficulty, className }: Props) {
  if (!difficulty || !(difficulty in STYLES)) return null;
  const d = difficulty as QuizDifficulty;
  return (
    <span
      className={[
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        STYLES[d],
        className ?? "",
      ].join(" ")}
    >
      {QUIZ_DIFFICULTY_LABELS[d]}
    </span>
  );
}
