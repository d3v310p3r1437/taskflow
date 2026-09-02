import { redirect } from "next/navigation";
import { getCrosswordAttemptResult, getCrosswordAttemptLeaderboard } from "@/server/actions/crossword-play";
import { CrosswordResultClient } from "./_components/CrosswordResultClient";

interface Props {
  params: Promise<{ id: string }>;
}

export const metadata = { title: "Үгийн сүлжээний үр дүн" };

export default async function CrosswordAttemptResultPage({ params }: Props) {
  const { id: attemptId } = await params;

  const [result, leaderboardResult] = await Promise.all([
    getCrosswordAttemptResult(attemptId),
    getCrosswordAttemptLeaderboard(attemptId),
  ]);
  if (!result.ok) redirect("/quiz");

  return (
    <CrosswordResultClient
      result={result.data}
      leaderboard={leaderboardResult.ok ? leaderboardResult.data : []}
    />
  );
}
