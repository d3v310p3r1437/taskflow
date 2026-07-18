import { notFound } from "next/navigation";
import { getReviewResult } from "@/server/actions/review-report";
import { ReviewResultClient } from "./_components/ReviewResultClient";

export default async function ReviewResultPage({
  params,
}: {
  params: Promise<{ subjectId: string }>;
}) {
  const { subjectId } = await params;
  const result = await getReviewResult(subjectId);
  if (!result.ok) notFound();

  return <ReviewResultClient data={result.data} />;
}
