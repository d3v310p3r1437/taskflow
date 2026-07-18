import { notFound } from "next/navigation";
import { getReviewForm } from "@/server/actions/review-take";
import { ReviewFormClient } from "./_components/ReviewFormClient";

export default async function ReviewFormPage({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const { assignmentId } = await params;
  const result = await getReviewForm(assignmentId);
  if (!result.ok) notFound();

  return <ReviewFormClient form={result.data} />;
}
