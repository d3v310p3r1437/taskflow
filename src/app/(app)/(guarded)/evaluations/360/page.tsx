import { redirect } from "next/navigation";
import { getMyPermissions } from "@/lib/rbac";
import { getReviewCycles } from "@/server/actions/review-cycles";
import { ReviewCyclesClient } from "./_components/ReviewCyclesClient";

export default async function ReviewCyclesPage() {
  const perms = await getMyPermissions();
  if (!perms.includes("*") && !perms.includes("review:manage") && !perms.includes("review:manage:unit")) {
    redirect("/forbidden");
  }

  const result = await getReviewCycles();
  const cycles = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">360° санал</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Олон талт (өөрийн, удирдлага, хамт олон, дэд ажилтан) саналын мөчлөг үүсгэж, үнэлэгч томилно.
        </p>
      </div>
      <ReviewCyclesClient initialCycles={cycles} />
    </div>
  );
}
