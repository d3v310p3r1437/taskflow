import { PageHeader } from "@/components/shared";
import { getMyReviewAssignments } from "@/server/actions/review-take";
import { MyReviewsClient } from "./_components/MyReviewsClient";

export const metadata = { title: "Миний үнэлэх санал" };

export default async function MyReviewsPage() {
  const result = await getMyReviewAssignments();
  const items = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Миний үнэлэх санал"
        description="Танд томилогдсон 360° санал — идэвхтэй мөчлөгүүд"
      />
      <MyReviewsClient items={items} />
    </div>
  );
}
