import { redirect } from "next/navigation";
import { getCrosswordPlayGrid } from "@/server/actions/crossword-play";
import { CrosswordPlayGrid } from "./_components/CrosswordPlayGrid";

interface Props {
  searchParams: Promise<{ a?: string }>;
}

export const metadata = { title: "Үгийн сүлжээ тоглох" };

export default async function CrosswordPlayPage({ searchParams }: Props) {
  const { a: attemptId } = await searchParams;
  if (!attemptId) redirect("/quiz");

  const result = await getCrosswordPlayGrid(attemptId);
  if (!result.ok) redirect("/quiz");

  return <CrosswordPlayGrid grid={result.data} />;
}
