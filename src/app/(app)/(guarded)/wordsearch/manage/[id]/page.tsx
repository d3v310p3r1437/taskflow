import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/rbac";
import { getPuzzleDetail } from "@/server/actions/wordsearch";
import { PuzzleDetailClient } from "./_components/PuzzleDetailClient";

export const metadata = { title: "Үг олдог дэлгэрэнгүй" };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function WordSearchPuzzleDetailPage({ params }: Props) {
  try {
    await requirePermission("wordsearch:manage");
  } catch {
    redirect("/forbidden");
  }

  const { id } = await params;

  const result = await getPuzzleDetail(id);
  if (!result.ok) redirect("/wordsearch/manage");

  return <PuzzleDetailClient puzzle={result.data} />;
}
