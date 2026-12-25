import Link from "next/link";
import { BookCheck, CalendarDays, CheckSquare, ChevronRight, CircleCheck, ClipboardCheck, Clock, HardHat, Inbox, ListChecks, Plane } from "lucide-react";
import type { InboxItem, InboxKey } from "@/lib/inbox/load";

const ICONS: Record<InboxKey, React.ElementType> = {
  tasks: CheckSquare, taskReview: ClipboardCheck, policies: BookCheck, petitions: Inbox, safety: HardHat, inspections: ListChecks, leave: CalendarDays, trips: Plane, corrections: Clock,
};
/** The desktop dashboard shows only these three, as before; the phone list shows everything. */
const BANNERS: Partial<Record<InboxKey, string>> = { policies: "policies-to-read", petitions: "petitions-to-answer", safety: "safety-to-do" };

export function InboxBanners({ items }: { items: InboxItem[] }) {
  return (Object.keys(BANNERS) as InboxKey[]).map((key) => {
    const i = items.find((x) => x.key === key);
    if (!i) return null;
    const Icon = ICONS[key];
    return (
      <Link key={key} href={i.href} data-testid={BANNERS[key]}
        className={`hidden items-center gap-3 rounded-xl px-5 py-4 text-sm font-medium hover:underline md:flex ${i.overdue > 0 ? "bg-danger-subtle text-danger-emphasis" : "bg-warning-subtle text-warning-emphasis"}`}>
        <Icon className="h-5 w-5 shrink-0" />
        {i.label} {i.count}{i.overdue > 0 && `, хугацаа хэтэрсэн ${i.overdue}`}
      </Link>
    );
  });
}

export function InboxList({ items }: { items: InboxItem[] }) {
  return (
    <section aria-labelledby="inbox-h" data-testid="my-inbox" className="md:hidden">
      <h2 id="inbox-h" className="mb-2 text-base font-semibold text-foreground">Танаас хүлээж буй</h2>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground"><CircleCheck className="h-5 w-5 text-success-emphasis" aria-hidden />Хүлээгдэж буй зүйл алга.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {items.map((i) => {
            const Icon = ICONS[i.key];
            return (
              <li key={i.key}>
                <Link href={i.href} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm text-foreground active:bg-muted">
                  <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1">{i.label}{i.overdue > 0 && <span className="block text-xs text-danger-emphasis">Хугацаа хэтэрсэн {i.overdue}</span>}</span>
                  <span className="font-semibold">{i.count}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
