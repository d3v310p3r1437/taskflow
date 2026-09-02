import { redirect } from "next/navigation";
import { getWordSearchAttemptResult, getWordSearchAttemptLeaderboard } from "@/server/actions/wordsearch-play";
import { WordSearchResultClient } from "./_components/WordSearchResultClient";

interface Props {
  params: Promise<{ id: string }>;
}

export const metadata = { title: "Үг олдогийн үр дүн" };

export default async function WordSearchAttemptResultPage({ params }: Props) {
  const { id: attemptId } = await params;

  const [result, leaderboardResult] = await Promise.all([
    getWordSearchAttemptResult(attemptId),
    getWordSearchAttemptLeaderboard(attemptId),
  ]);
  if (!result.ok) redirect("/quiz");

  return (
    <WordSearchResultClient
      result={result.data}
      leaderboard={leaderboardResult.ok ? leaderboardResult.data : []}
    />
  );
}
