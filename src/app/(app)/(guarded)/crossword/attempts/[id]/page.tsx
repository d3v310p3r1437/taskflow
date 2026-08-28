import { redirect } from "next/navigation";
import { getCrosswordAttemptResult } from "@/server/actions/crossword-play";
import { CrosswordResultClient } from "./_components/CrosswordResultClient";

interface Props {
  params: Promise<{ id: string }>;
}

export const metadata = { title: "Үгийн сүлжээний үр дүн" };

export default async function CrosswordAttemptResultPage({ params }: Props) {
  const { id: attemptId } = await params;

  const result = await getCrosswordAttemptResult(attemptId);
  if (!result.ok) redirect("/quiz");

  return <CrosswordResultClient result={result.data} />;
}
