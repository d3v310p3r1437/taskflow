"use client";

import { useEffect, useRef, useState } from "react";
import { LobbyView } from "./LobbyView";
import { QuestionView } from "./QuestionView";
import { QuestionResultView } from "./QuestionResultView";
import { FinishedView } from "./FinishedView";
import type { LiveStatePayload, LeaderboardEntry, QuestionForClient } from "@/lib/live-quiz-queries";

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
          questionId: state.activeQuestion.questionId,
          text:       state.activeQuestion.text,
          imageUrl:   state.activeQuestion.imageUrl,
          answers:    state.activeQuestion.answers,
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

export function LiveQuizClient({ sessionId, userId, isHost, initialState }: Props) {
  const [fullState, setFullState] = useState<LiveStatePayload>(initialState);
  const [ui, setUI]               = useState<UIState>(() => deriveUIState(initialState));
  // Track last question data for result phase (need answer texts)
  const lastQuestionRef = useRef<QuestionForClient | null>(
    initialState.activeQuestion
      ? { questionId: initialState.activeQuestion.questionId, text: initialState.activeQuestion.text, imageUrl: initialState.activeQuestion.imageUrl, answers: initialState.activeQuestion.answers }
      : null,
  );

  useEffect(() => {
    const es = new EventSource(`/api/quiz/live/${sessionId}/stream`);

    es.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data as string) as Record<string, unknown>;
        const type    = payload.type as string;

        switch (type) {
          case "session_state": {
            const state = payload as unknown as LiveStatePayload & { type: string };
            setFullState(state);
            const nextUI = deriveUIState(state);
            setUI(nextUI);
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

          case "question_started": {
            const question = payload.question as QuestionForClient;
            lastQuestionRef.current = question;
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
            setUI((prev) =>
              prev.phase === "question"
                ? { ...prev, myAnswerId: answerId }
                : prev,
            );
            break;
          }

          case "question_result": {
            const lb = payload.leaderboard as LeaderboardEntry[];
            setFullState((prev) => ({ ...prev, participants: lb }));
            setUI((prev) => ({
              phase:           "question_result",
              questionIndex:   payload.questionIndex as number,
              totalQuestions:  fullState.totalQuestions,
              correctAnswerId: payload.correctAnswerId as string | null,
              leaderboard:     lb,
              myAnswerId:      prev.phase === "question" ? prev.myAnswerId : null,
              myScore:         0,
              remainingMs:     5_000,
              lastQuestion:    lastQuestionRef.current,
            }));
            break;
          }

          case "session_finished": {
            const lb = payload.finalLeaderboard as LeaderboardEntry[];
            setUI({ phase: "finished", finalLeaderboard: lb });
            break;
          }
        }
      } catch { /* malformed event */ }
    };

    es.onerror = () => {
      // Browser will auto-reconnect; SSE route sends fresh session_state on connect
    };

    return () => es.close();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  if (ui.phase === "lobby") {
    return (
      <LobbyView
        sessionId={sessionId}
        state={fullState}
        isHost={isHost}
        userId={userId}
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
      />
    );
  }

  if (ui.phase === "finished") {
    return (
      <FinishedView
        quizTitle={fullState.quizTitle}
        leaderboard={ui.finalLeaderboard}
        userId={userId}
      />
    );
  }

  return null;
}
