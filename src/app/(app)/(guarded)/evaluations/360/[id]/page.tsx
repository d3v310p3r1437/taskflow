import { redirect, notFound } from "next/navigation";
import { getMyPermissions } from "@/lib/rbac";
import {
  getReviewCycleById, getReviewOrgUsers, getReviewSubjectCandidates,
} from "@/server/actions/review-cycles";
import { ReviewCycleDetailClient } from "./_components/ReviewCycleDetailClient";

export default async function ReviewCycleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const perms = await getMyPermissions();
  if (!perms.includes("*") && !perms.includes("review:manage") && !perms.includes("review:manage:unit")) {
    redirect("/forbidden");
  }

  const { id } = await params;
  const [cycleResult, usersResult, candidatesResult] = await Promise.all([
    getReviewCycleById(id),
    getReviewOrgUsers(),          // бүтэн roster — reviewer сонгох (дурын ажилтан)
    getReviewSubjectCandidates(), // scope-оор шүүсэн — subject нэмэх
  ]);

  if (!cycleResult.ok) notFound();
  const orgUsers          = usersResult.ok ? usersResult.data : [];
  const subjectCandidates = candidatesResult.ok ? candidatesResult.data : [];

  return (
    <ReviewCycleDetailClient
      cycle={cycleResult.data}
      orgUsers={orgUsers}
      subjectCandidates={subjectCandidates}
    />
  );
}
