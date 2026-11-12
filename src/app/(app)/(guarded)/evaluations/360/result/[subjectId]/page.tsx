import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { getReviewResult } from "@/server/actions/review-report";
import { REVIEW_RESULT_LOCKED_MSG } from "@/lib/review/gates";
import { EmptyState } from "@/components/shared/EmptyState";
import { ReviewResultClient } from "./_components/ReviewResultClient";

export default async function ReviewResultPage({
  params,
}: {
  params: Promise<{ subjectId: string }>;
}) {
  const { subjectId } = await params;
  const result = await getReviewResult(subjectId);
  if (!result.ok) {
    // R360-001: the cycle is still open — a friendly notice instead of 404.
    if (result.error === REVIEW_RESULT_LOCKED_MSG) {
      return <EmptyState icon={Lock} title="Үр дүн одоогоор нээгдээгүй" description={REVIEW_RESULT_LOCKED_MSG} />;
    }
    notFound();
  }

  return <ReviewResultClient data={result.data} />;
}
