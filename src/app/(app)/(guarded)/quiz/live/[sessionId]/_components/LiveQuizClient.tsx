"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LobbyView } from "./LobbyView";
import { QuestionView } from "./QuestionView";
import { QuestionResultView } from "./QuestionResultView";
import { FinishedView } from "./FinishedView";
import { getLiveSessionState } from "@/server/actions/quiz-live";
import type { LiveStatePayload, LeaderboardEntry, QuestionForClient, LobbyInfo } from "@/lib/live-quiz-queries";

// DB-төлөвийн монотон rank — watchdog ЗӨВХӨН урагш шилжилтийг сэргээнэ.
// Тэнцүү → skip (countdown анивчихгүй); ухрах → skip (stale snapshot SSE-ээс хожуу
// ирж UI-г ухраахаас сэргийлнэ). lobby < active(0) < question_result(0) < active(1) < … < finished.
function stateRank(s: { status: string; currentQuestionIndex: number }): number {
  if (s.status === "finished") return Number.POSITIVE_INFINITY;
  if (s.status === "lobby")    return -1;
  return s.currentQuestionIndex * 2 + (s.status === "question_result" ? 1 : 0);
}

type UIState =
  | { phase: "lobby" }
  | {
      phase:           "question";
      questionIndex:   number;
      question:        QuestionForClient;
      durationSeconds: number;
      remainingMs:     number;
      myAnswerId:      string | null;
    }
  | {
      phase:             "question_result";
      questionIndex:     number;
      totalQuestions:    number;
      correctAnswerId:   string | null;
      leaderboard:       LeaderboardEntry[];
      myAnswerId:        string | null;
      myScore:           number;
      remainingMs:       number;
      lastQuestion:      QuestionForClient | null;
      rankDeltas:        Record<string, number>;   // userId → өмнөх tick-ээс байрын өөрчлөлт (+ дээшилсэн)
      questionScores:    Record<string, number>;   // userId → тухайн асуултаас авсан оноо
    }
  | {
      phase:          "finished";
      finalLeaderboard: LeaderboardEntry[];
    };

interface Props {
  sessionId:    string;
  userId:       string;
  isHost:       boolean;
  initialState: LiveStatePayload;
  lobbyInfo:    LobbyInfo;
}

function deriveUIState(state: LiveStatePayload): UIState {
  switch (state.status) {
    case "lobby": return { phase: "lobby" };
    case "active":
      if (!state.activeQuestion) return { phase: "lobby" };
      return {
        phase:           "question",
        questionIndex:   state.currentQuestionIndex,
        question: {
          questionId:   state.activeQuestion.questionId,
          text:         state.activeQuestion.text,
          imageUrl:     state.activeQuestion.imageUrl,
          difficulty:   state.activeQuestion.difficulty,
          categoryName: state.activeQuestion.categoryName,
          explanation:  state.activeQuestion.explanation,
          answers:      state.activeQuestion.answers,
        },
        durationSeconds: state.activeQuestion.durationSeconds,
        remainingMs:     state.activeQuestion.remainingMs,
        myAnswerId:      state.activeQuestion.myAnswerId,
      };
    case "question_result":
      if (!state.questionResult) return { phase: "lobby" };
      return {
        phase:           "question_result",
        questionIndex:   state.currentQuestionIndex,
        totalQuestions:  state.totalQuestions,
        correctAnswerId: state.questionResult.correctAnswerId,
        leaderboard:     state.questionResult.leaderboard,
        myAnswerId:      state.questionResult.myAnswerId,
        myScore:         state.questionResult.myScore,
        remainingMs:     state.questionResult.remainingMs,
        lastQuestion:    null,
        rankDeltas:      {},   // watchdog/reconnect замд түүх байхгүй тул сумгүй
        questionScores:  state.questionResult.scores ?? {},
      };
    case "finished":
      return {
        phase:           "finished",
        finalLeaderboard: state.finalLeaderboard ?? [],
      };
    default:
      return { phase: "lobby" };
  }
}

export function LiveQuizClient({ sessionId, userId, isHost, initialState, lobbyInfo }: Props) {
  const router = useRouter();
  const [fullState, setFullState] = useState<LiveStatePayload>(initialState);
  const [ui, setUI]               = useState<UIState>(() => deriveUIState(initialState));
  // Track last question data for result phase (need answer texts)
  const lastQuestionRef = useRef<QuestionForClient | null>(
    initialState.activeQuestion
      ? { questionId: initialState.activeQuestion.questionId, text: initialState.activeQuestion.text, imageUrl: initialState.activeQuestion.imageUrl, difficulty: initialState.activeQuestion.difficulty, categoryName: initialState.activeQuestion.categoryName, explanation: initialState.activeQuestion.explanation, answers: initialState.activeQuestion.answers }
      : null,
  );
  // Watchdog: сүүлд харуулсан DB-төлөвийн rank + дууссан эсэх
  const lastRankRef  = useRef<number>(stateRank(initialState));
  const finishedRef  = useRef<boolean>(initialState.status === "finished");
  // Leaderboard байрын өөрчлөлт харуулах: өмнөх question_result-ийн userId→rank.
  // questionIndex-ээр түгжинэ — ижил дүн давхар ирвэл (давхар emit) baseline-аа
  // дахин шинэчилж delta-г 0 болгохоос сэргийлнэ.
  const prevRanksRef   = useRef<Map<string, number>>(new Map());
  const prevRankIdxRef = useRef<number>(-1);
  const lastDeltasRef  = useRef<Record<string, number>>({});
  // Тухайн асуултын өөрийн оноо (answer_confirmed-ээс stash) — question_result дээр найдвартай харуулах.
  // question_started бүрд null болгож reset хийнэ.
  const myScoreRef   = useRef<number | null>(null);

  useEffect(() => {
    // Байрын өөрчлөлт (delta)-г тооцоолно. SSE push БОЛОН watchdog/DB зам ХОЁУЛАА ашиглана
    // — аль ч зам question_result-ийг render хийсэн сум зөв гарна. questionIndex-ээр түгжинэ:
    // ижил дүн дахин орвол baseline-аа хөдөлгөхгүй, өмнө бодсоныг буцаана.
    function computeRankDeltas(qIdx: number, lb: LeaderboardEntry[]): Record<string, number> {
      if (qIdx === prevRankIdxRef.current) return lastDeltasRef.current;
      const deltas: Record<string, number> = {};
      for (const e of lb) {
        const prev = prevRanksRef.current.get(e.userId);
        if (prev !== undefined) deltas[e.userId] = prev - e.rank;
      }
      prevRanksRef.current   = new Map(lb.map((e) => [e.userId, e.rank]));
      prevRankIdxRef.current = qIdx;
      lastDeltasRef.current  = deltas;
      return deltas;
    }

    // Серверийн бүрэн төлөвийг DB-truth болгон нэвтрүүлэх (session_state + watchdog хоёул ашиглана)
    function applyServerState(state: LiveStatePayload) {
      setFullState(state);
      if (state.activeQuestion) {
        lastQuestionRef.current = {
          questionId:   state.activeQuestion.questionId,
          text:         state.activeQuestion.text,
          imageUrl:     state.activeQuestion.imageUrl,
          difficulty:   state.activeQuestion.difficulty,
          categoryName: state.activeQuestion.categoryName,
          explanation:  state.activeQuestion.explanation,
          answers:      state.activeQuestion.answers,
        };
      }
      const nextUI = deriveUIState(state);
      // Дүнгийн харагдацад асуултын хариултын текст (correctAnswerText) + байрын өөрчлөлтийн сум
      if (nextUI.phase === "question_result") {
        // QUIZ-004: тайлбар зөвхөн дүнгийн үед серверээс ирнэ
        nextUI.lastQuestion = lastQuestionRef.current
          ? { ...lastQuestionRef.current, explanation: state.questionResult?.explanation ?? null }
          : null;
        if (state.questionResult) {
          nextUI.rankDeltas = computeRankDeltas(state.currentQuestionIndex, state.questionResult.leaderboard);
        }
      }
      setUI(nextUI);
      lastRankRef.current = stateRank(state);
      if (state.status === "finished") finishedRef.current = true;
    }

    const es = new EventSource(`/api/quiz/live/${sessionId}/stream`);

    es.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data as string) as Record<string, unknown>;
        const type    = payload.type as string;

        switch (type) {
          case "session_state": {
            const state = payload as unknown as LiveStatePayload & { type: string };
            applyServerState(state);
            break;
          }

          case "participant_joined": {
            setFullState((prev) => ({
              ...prev,
              participants: [
                ...prev.participants.filter((p) => p.userId !== (payload.userId as string)),
                { userId: payload.userId as string, name: payload.name as string, totalScore: 0 },
              ],
            }));
            break;
          }

          case "participant_left": {
            const leftId = payload.userId as string;
            setFullState((prev) => ({
              ...prev,
              participants: prev.participants.filter((p) => p.userId !== leftId),
            }));
            break;
          }

          case "you_were_removed": {
            toast.error("Таныг зохион байгуулагч lobby-с хаслаа.");
            es.close();
            clearInterval(watchdog);
            router.push("/quiz");
            return;
          }

          case "question_started": {
            const question = payload.question as QuestionForClient;
            lastQuestionRef.current = question;
            lastRankRef.current = (payload.questionIndex as number) * 2;
            myScoreRef.current  = null;   // шинэ асуулт — өмнөх оноог цэвэрлэнэ
            setUI({
              phase:           "question",
              questionIndex:   payload.questionIndex as number,
              question,
              durationSeconds: payload.durationSeconds as number,
              remainingMs:     (payload.durationSeconds as number) * 1000,
              myAnswerId:      null,
            });
            break;
          }

          case "answer_confirmed": {
            const answerId = payload.answerId as string;
            myScoreRef.current = (payload.score as number) ?? 0;   // stash — дүнд харуулна
            setUI((prev) =>
              prev.phase === "question"
                ? { ...prev, myAnswerId: answerId }
                : prev,
            );
            break;
          }

          case "question_result": {
            const lb     = payload.leaderboard as LeaderboardEntry[];
            const scores = payload.scores as Record<string, number> | undefined;
            lastRankRef.current = (payload.questionIndex as number) * 2 + 1;
            const rankDeltas = computeRankDeltas(payload.questionIndex as number, lb);
            setFullState((prev) => ({ ...prev, participants: lb }));
            setUI((prev) => ({
              phase:           "question_result",
              questionIndex:   payload.questionIndex as number,
              totalQuestions:  fullState.totalQuestions,
              correctAnswerId: payload.correctAnswerId as string | null,
              leaderboard:     lb,
              myAnswerId:      prev.phase === "question" ? prev.myAnswerId : null,
              // Найдвартай: эхлээд answer_confirmed-ээс stash хийсэн оноо, тэгэхгүй бол push scores map
              myScore:         myScoreRef.current ?? scores?.[userId] ?? 0,
              remainingMs:     5_000,
              lastQuestion:    lastQuestionRef.current
                ? { ...lastQuestionRef.current, explanation: (payload.explanation as string | null | undefined) ?? null }
                : null,
              rankDeltas,
              questionScores:  scores ?? {},
            }));
            break;
          }

          case "session_finished": {
            const lb = payload.finalLeaderboard as LeaderboardEntry[];
            finishedRef.current = true;
            lastRankRef.current = Number.POSITIVE_INFINITY;
            setUI({ phase: "finished", finalLeaderboard: lb });
            break;
          }
        }
      } catch { /* malformed event */ }
    };

    es.onerror = () => {
      // Browser will auto-reconnect; SSE route sends fresh session_state on connect
    };

    // Watchdog: DB бол цорын ганц эх сурвалж. SSE эвент алдагдсан ч (ялангуяа сүүлийн
    // session_finished — араас нь эвент ирэхгүй тул push дээр гацдаг) 3 сек тутам
    // серверийн бодит төлөвтэй тулгаж, ЗӨВХӨН гарын үсэг зөрсөн үед л залруулна
    // (тогтмол төлөвт хөндөхгүй → countdown анивчихгүй). remainingMs нь DB-аас тооцоологдоно.
    const watchdog = setInterval(async () => {
      if (finishedRef.current) return;
      try {
        const res = await getLiveSessionState(sessionId);
        if (!res.ok) return;
        // Зөвхөн урагш шилжилтийг сэргээнэ (алдагдсан push). Тэнцүү/ухрахыг үл хэрэгснэ.
        if (stateRank(res.data) > lastRankRef.current) {
          applyServerState(res.data);
        }
      } catch { /* transient — дараагийн tick дээр дахин оролдоно */ }
    }, 3_000);

    return () => { es.close(); clearInterval(watchdog); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  if (ui.phase === "lobby") {
    return (
      <LobbyView
        sessionId={sessionId}
        state={fullState}
        isHost={isHost}
        userId={userId}
        lobbyInfo={lobbyInfo}
      />
    );
  }

  if (ui.phase === "question") {
    return (
      <QuestionView
        sessionId={sessionId}
        questionId={ui.question.questionId}
        questionIndex={ui.questionIndex}
        totalQuestions={fullState.totalQuestions}
        text={ui.question.text}
        imageUrl={ui.question.imageUrl}
        difficulty={ui.question.difficulty}
        categoryName={ui.question.categoryName}
        answers={ui.question.answers}
        durationSeconds={ui.durationSeconds}
        remainingMs={ui.remainingMs}
        initialAnswerId={ui.myAnswerId}
      />
    );
  }

  if (ui.phase === "question_result") {
    const correctAnswerText = ui.lastQuestion
      ? (ui.lastQuestion.answers.find((a) => a.id === ui.correctAnswerId)?.text ?? null)
      : null;
    return (
      <QuestionResultView
        correctAnswerId={ui.correctAnswerId}
        leaderboard={ui.leaderboard}
        myAnswerId={ui.myAnswerId}
        myScore={ui.myScore}
        remainingMs={ui.remainingMs}
        questionIndex={ui.questionIndex}
        totalQuestions={ui.totalQuestions}
        userId={userId}
        correctAnswerText={correctAnswerText}
        difficulty={ui.lastQuestion?.difficulty ?? null}
        categoryName={ui.lastQuestion?.categoryName ?? null}
        explanation={ui.lastQuestion?.explanation ?? null}
        rankDeltas={ui.rankDeltas}
        questionScores={ui.questionScores}
      />
    );
  }

  if (ui.phase === "finished") {
    return (
      <FinishedView
        sessionId={sessionId}
        quizTitle={fullState.quizTitle}
        leaderboard={ui.finalLeaderboard}
        userId={userId}
      />
    );
  }

  return null;
}
