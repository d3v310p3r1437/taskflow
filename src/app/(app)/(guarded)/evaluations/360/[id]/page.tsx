import { redirect, notFound } from "next/navigation";
import { getMyPermissions } from "@/lib/rbac";
import { getReviewCycleById, getReviewOrgUsers } from "@/server/actions/review-cycles";
import { ReviewCycleDetailClient } from "./_components/ReviewCycleDetailClient";

export default async function ReviewCycleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const perms = await getMyPermissions();
  if (!perms.includes("*") && !perms.includes("review:manage")) {
    redirect("/forbidden");
  }

  const { id } = await params;
  const [cycleResult, usersResult] = await Promise.all([
    getReviewCycleById(id),
    getReviewOrgUsers(),
  ]);

  if (!cycleResult.ok) notFound();
  const orgUsers = usersResult.ok ? usersResult.data : [];

  return <ReviewCycleDetailClient cycle={cycleResult.data} orgUsers={orgUsers} />;
}
