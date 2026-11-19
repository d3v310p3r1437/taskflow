import { PageHeader } from "@/components/shared";
import Link from "next/link";
import { BarChart3, ChevronRight } from "lucide-react";
import { getMyReviewAssignments, getMyReviewResults } from "@/server/actions/review-take";
import { formatDate } from "@/lib/utils/format";
import { MyReviewsClient } from "./_components/MyReviewsClient";

export const metadata = { title: "Миний үнэлэх санал" };

export default async function MyReviewsPage() {
  const [result, resultsRes] = await Promise.all([getMyReviewAssignments(), getMyReviewResults()]);
  const items = result.ok ? result.data : [];
  const myResults = resultsRes.ok ? resultsRes.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Миний үнэлэх санал"
        description="Танд томилогдсон 360° санал (идэвхтэй мөчлөгүүд) ба өөрийн үр дүн"
      />
      <MyReviewsClient items={items} />

      {/* R360-007 / Q-16: the employee's own results, once a cycle is closed */}
      <section className="space-y-3" aria-labelledby="my-360-results">
        <h2 id="my-360-results" className="text-sm font-semibold text-foreground">Миний үр дүн</h2>
        {myResults.length === 0 ? (
          <p className="text-sm text-muted-foreground">Хаагдсан мөчлөгийн үр дүн одоогоор алга.</p>
        ) : (
          <div className="space-y-2">
            {myResults.map((r) => (
              <Link
                key={r.subjectId}
                href={`/evaluations/360/result/${r.subjectId}`}
                className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-sm transition-colors hover:bg-muted/40"
              >
                <BarChart3 className="h-5 w-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground truncate">{r.cycleTitle}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(r.periodStart)} – {formatDate(r.periodEnd)}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
