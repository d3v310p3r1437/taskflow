import Link from "next/link";
import { cn } from "@/lib/utils";

/** A row of links that switch one period (year, quarter); works without client JS. */
export function PeriodLinks({ label, items }: { label: string; items: { href: string; text: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1.5">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={i.active ? "page" : undefined}
          className={cn("rounded-md border px-3 py-1.5 text-sm", i.active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted")}>
          {i.text}
        </Link>
      ))}
    </nav>
  );
}
