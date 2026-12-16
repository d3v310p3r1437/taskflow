"use client";

// Backlog (2026-12-16): who may send words while the puzzle collects them, and who has / hasn't yet —
// with a reminder to those who haven't sent enough. Updates live with the review page's signals.

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellRing, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { remindCollection, type RosterEntry } from "@/server/actions/wordsearch-collect";
import { ROSTER_STATUS_LABEL, COLLECT_REMIND_COOLDOWN_MIN, type RosterStatus } from "@/lib/wordsearch/collect";
import { formatDateTime } from "@/lib/utils/format";

type Filter = "all" | RosterStatus;
const VARIANT = { done: "success", partial: "warning", none: "neutral" } as const;

export function CollectionRoster({ puzzleId, roster, maxWords, open, lastRemindedAt }: {
  puzzleId: string; roster: RosterEntry[]; maxWords: number; open: boolean; lastRemindedAt: Date | null;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();

  const counts = useMemo(() => {
    const c = { all: roster.length, done: 0, partial: 0, none: 0 };
    for (const r of roster) c[r.status] += 1;
    return c;
  }, [roster]);
  const shown = roster.filter((r) => (filter === "all" || r.status === filter)
    && (!query.trim() || r.name.toLowerCase().includes(query.trim().toLowerCase())));
  const toRemind = roster.filter((r) => r.isActive && r.status !== "done").length;
  // Server enforces the cooldown; the button just says when it opens again.
  const nextAt = lastRemindedAt ? new Date(lastRemindedAt).getTime() + COLLECT_REMIND_COOLDOWN_MIN * 60_000 : 0;
  const [now] = useState(() => Date.now());
  const coolingDown = nextAt > now;

  function remind() {
    start(async () => {
      const res = await remindCollection(puzzleId);
      setConfirm(false);
      if (res.ok) { toast.success(`${res.data.count} хүнд сануулга илгээлээ.`); router.refresh(); }
      else toast.error(res.error);
    });
  }

  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: "Бүгд" },
    { value: "done", label: ROSTER_STATUS_LABEL.done },
    { value: "partial", label: ROSTER_STATUS_LABEL.partial },
    { value: "none", label: ROSTER_STATUS_LABEL.none },
  ];

  return (
    <section aria-labelledby="roster-h" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="roster-h" className="font-semibold">
          Оролцогчид <span className="text-sm font-normal text-muted-foreground">({counts.done + counts.partial}/{counts.all} илгээсэн)</span>
        </h2>
        {open && (
          <Button size="sm" variant="outline" onClick={() => setConfirm(true)} disabled={pending || toRemind === 0 || coolingDown}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <BellRing className="h-4 w-4" aria-hidden />}
            Сануулах ({toRemind})
          </Button>
        )}
      </div>
      {lastRemindedAt && (
        <p className="text-xs text-muted-foreground">
          Сүүлд сануулсан: {formatDateTime(lastRemindedAt)}
          {coolingDown && <> · дахин {formatDateTime(new Date(nextAt))}-аас хойш</>}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Оролцогчийн төлөвөөр шүүх" className="flex flex-wrap gap-1">
          {filters.map((f) => (
            <Button key={f.value} size="sm" variant={filter === f.value ? "default" : "outline"} aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}>
              {f.label} ({counts[f.value]})
            </Button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-56">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Нэрээр хайх…" aria-label="Оролцогч хайх" className="pl-8" />
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">Тохирох оролцогч алга.</p>
      ) : (
        <ul aria-label="Оролцогчдын жагсаалт" className="max-h-80 divide-y divide-border overflow-auto rounded-lg border border-border">
          {shown.map((r) => (
            <li key={r.userId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 truncate">{r.name}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="tabular-nums text-muted-foreground">{r.submitted}/{maxWords}</span>
                {!r.isActive && <StatusBadge variant="neutral" label="Идэвхгүй" />}
                <StatusBadge variant={VARIANT[r.status]} label={ROSTER_STATUS_LABEL[r.status]} />
              </span>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Сануулга илгээх үү?"
        description={`Үг илгээгээгүй болон дутуу илгээсэн ${toRemind} хүнд дотоод мэдэгдэл очно. Сануулгыг ${COLLECT_REMIND_COOLDOWN_MIN} минутад нэг удаа илгээж болно.`}
        confirmLabel="Илгээх"
        onConfirm={remind}
      />
    </section>
  );
}
