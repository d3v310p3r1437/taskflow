"use client";

// Backlog (2026-12-16): who may send words while the puzzle collects them, and who has / hasn't yet.
// Order: Бүрэн → Дутуу → Илгээгээгүй. Remind one person (bell on the row) or everyone due —
// each person at most once per COLLECT_REMIND_COOLDOWN_MIN; the server enforces it under a lock.
// Updates live with the review page's signals.

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, BellRing, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { remindCollection, type RosterEntry } from "@/server/actions/wordsearch-collect";
import {
  ROSTER_STATUS_LABEL, COLLECT_REMIND_COOLDOWN_MIN, type RosterStatus,
} from "@/lib/wordsearch/collect";
import { formatDateTime } from "@/lib/utils/format";

type Filter = "all" | RosterStatus;
const VARIANT = { done: "success", partial: "warning", none: "neutral" } as const;

/** null = everyone due; otherwise one person. */
type RemindTarget = { userId: string; name: string } | null;

export function CollectionRoster({ puzzleId, roster, maxWords, open, viewerId }: {
  puzzleId: string; roster: RosterEntry[]; maxWords: number; open: boolean; viewerId: string;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState<{ target: RemindTarget } | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // userId or "all"
  const [, start] = useTransition();

  // coolingDown comes from the server at load; refresh once when the earliest cooldown ends so the
  // bells and the «Бүгдэд» count reopen without a manual reload.
  useEffect(() => {
    const ends = roster.filter((r) => r.coolingDown && r.lastRemindedAt)
      .map((r) => new Date(r.lastRemindedAt!).getTime() + COLLECT_REMIND_COOLDOWN_MIN * 60_000);
    if (ends.length === 0) return;
    const timer = setTimeout(() => router.refresh(), Math.max(0, Math.min(...ends) - Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [roster, router]);

  const counts = useMemo(() => {
    const c = { all: roster.length, done: 0, partial: 0, none: 0 };
    for (const r of roster) c[r.status] += 1;
    return c;
  }, [roster]);
  const remindable = (r: RosterEntry) => r.isActive && r.status !== "done" && r.userId !== viewerId;
  const due = roster.filter((r) => remindable(r) && !r.coolingDown).length;
  const shown = roster.filter((r) => (filter === "all" || r.status === filter)
    && (!query.trim() || r.name.toLowerCase().includes(query.trim().toLowerCase())));

  function remind(target: RemindTarget) {
    setBusy(target?.userId ?? "all");
    start(async () => {
      const res = await remindCollection({ puzzleId, userId: target?.userId });
      setConfirm(null);
      setBusy(null);
      if (res.ok) {
        toast.success(target ? `${target.name}-д сануулга илгээлээ.` : `${res.data.count} хүнд сануулга илгээлээ.`);
        router.refresh();
      } else toast.error(res.error);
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
          <Button size="sm" variant="outline" onClick={() => setConfirm({ target: null })} disabled={busy !== null || due === 0}>
            {busy === "all" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <BellRing className="h-4 w-4" aria-hidden />}
            Бүгдэд сануулах ({due})
          </Button>
        )}
      </div>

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
          {shown.map((r) => {
            const cooling = r.coolingDown; // computed by the server at load; the server re-checks on send
            return (
              <li key={r.userId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate">{r.name}</span>
                  {r.lastRemindedAt && (
                    <span className="block text-xs text-muted-foreground">Сүүлд сануулсан: {formatDateTime(r.lastRemindedAt)}</span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="tabular-nums text-muted-foreground">{r.submitted}/{maxWords}</span>
                  {!r.isActive && <StatusBadge variant="neutral" label="Идэвхгүй" />}
                  <StatusBadge variant={VARIANT[r.status]} label={ROSTER_STATUS_LABEL[r.status]} />
                  {open && remindable(r) && (
                    <Button
                      size="icon" variant="ghost" className="h-8 w-8"
                      aria-label={`${r.name}-д сануулах`}
                      title={cooling ? `${COLLECT_REMIND_COOLDOWN_MIN} минутад нэг удаа сануулна` : "Сануулах"}
                      disabled={busy !== null || cooling}
                      onClick={() => setConfirm({ target: { userId: r.userId, name: r.name } })}
                    >
                      {busy === r.userId ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Bell className="h-4 w-4" aria-hidden />}
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => { if (!o) setConfirm(null); }}
        title="Сануулга илгээх үү?"
        description={confirm?.target
          ? `${confirm.target.name}-д дотоод мэдэгдэл очно. Нэг хүнд ${COLLECT_REMIND_COOLDOWN_MIN} минутад нэг удаа сануулна.`
          : `Үг илгээгээгүй болон дутуу илгээсэн ${due} хүнд дотоод мэдэгдэл очно (сүүлийн ${COLLECT_REMIND_COOLDOWN_MIN} минутад сануулга авсан хүмүүсийг алгасна).`}
        confirmLabel="Илгээх"
        onConfirm={() => remind(confirm?.target ?? null)}
      />
    </section>
  );
}
