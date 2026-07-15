import { redirect } from "next/navigation";
import { getAttemptResult } from "@/server/actions/quiz-take";
import { AttemptResultClient } from "./_components/AttemptResultClient";

interface Props {
  params: Promise<{ id: string }>;
}

export const metadata = { title: "Тестийн үр дүн" };

export default async function AttemptResultPage({ params }: Props) {
  const { id: attemptId } = await params;

  const result = await getAttemptResult(attemptId);
  if (!result.ok) redirect("/quiz");

  return <AttemptResultClient result={result.data} />;
}
