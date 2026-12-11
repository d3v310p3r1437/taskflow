import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/rbac";
import { getPuzzleDetail } from "@/server/actions/wordsearch";
import { getCollectionReview } from "@/server/actions/wordsearch-collect";
import { getWordSearchCategories } from "@/server/actions/wordsearch-words";
import { PuzzleDetailClient } from "./_components/PuzzleDetailClient";
import { CollectionReviewClient } from "./_components/CollectionReviewClient";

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

  // RM-10: no grid yet — review the participants' words instead.
  if (result.data.status === "collecting") {
    const [review, categories] = await Promise.all([getCollectionReview(id), getWordSearchCategories()]);
    if (!review.ok) redirect("/wordsearch/manage");
    return <CollectionReviewClient review={review.data} categories={categories.ok ? categories.data : []} />;
  }

  return <PuzzleDetailClient puzzle={result.data} />;
}
