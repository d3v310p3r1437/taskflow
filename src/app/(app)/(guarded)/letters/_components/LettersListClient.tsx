"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Mail, Send, MailOpen, Search, Plus, X, Users } from "lucide-react";
import { formatDateTime } from "@/lib/utils/format";
import { getReceivedLetters, getSentLetters } from "@/server/actions/letters";
import type { LetterListItem, LetterListResult } from "@/server/actions/letters";

type ReadFilter = "all" | "read" | "unread";

interface Props {
  received:    LetterListResult;
  sent:        LetterListResult;
  initialTab:  "received" | "sent";
  unreadCount: number;
}

// ── Small avatar circle ───────────────────────────────────────
function LetterAvatar({
  name,
  avatarUrl,
  highlight,
}: {
  name:       string;
  avatarUrl?: string | null;
  highlight?: boolean;
}) {
  const dotIdx  = name.indexOf(".");
  const firstName = dotIdx >= 0 ? name.slice(dotIdx + 1) : name;
  const initial = firstName.replace(/[^а-яёөүА-ЯЁӨҮA-Za-z]/g, "").charAt(0).toUpperCase() || "?";
  return (
    <div
      className={`mt-0.5 h-9 w-9 shrink-0 rounded-full overflow-hidden flex items-center justify-center ${
        highlight
          ? "bg-amber-100 dark:bg-amber-900/30"
          : "bg-primary/10"
      }`}
    >
      {avatarUrl ? (
        <img src={avatarUrl} alt={name} className="h-full w-full object-cover rounded-full" />
      ) : (
        <span
          className={`text-xs font-semibold ${
            highlight ? "text-amber-700 dark:text-amber-300" : "text-primary"
          }`}
        >
          {initial}
        </span>
      )}
    </div>
  );
}

// ── Recipient names formatted string ─────────────────────────
function recipientLabel(names: string[], count: number): string {
  if (count === 0) return "Хүлээн авагч байхгүй";
  if (count === 1) return `${names[0] ?? "?"}-д илгээсэн`;
  if (count === 2) return `${names[0] ?? "?"}, ${names[1] ?? "?"} нарт`;
  return `${names[0] ?? "?"} болон бусад ${count - 1} хүнд`;
}

// ── Recipients modal ──────────────────────────────────────────
function RecipientsModal({
  subject,
  names,
  onClose,
}: {
  subject: string;
  names:   string[];
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        className="w-80 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground mb-0.5">Хүлээн авагчид</p>
            <h3 className="text-sm font-semibold text-foreground line-clamp-2">{subject}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">{names.length} хүн</p>
        <div className="space-y-2">
          {names.map((name, i) => (
            <div key={i} className="flex items-center gap-2.5 text-sm text-foreground">
              <div className="h-6 w-6 shrink-0 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-semibold text-primary">
                {(name.includes(".") ? name.slice(name.indexOf(".") + 1) : name).replace(/[^а-яёөүА-ЯЁӨҮA-Za-z]/g, "").charAt(0).toUpperCase() || "?"}
              </div>
              {name}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────
export function LettersListClient({ received, sent, initialTab, unreadCount: initialUnreadCount }: Props) {
  const [tab, setTab]             = useState<"received" | "sent">(initialTab);
  const [search, setSearch]       = useState("");
  const [readFilter, setReadFilter] = useState<ReadFilter>("all");

  const [receivedItems, setReceivedItems] = useState<LetterListItem[]>(received.items);
  const [sentItems,     setSentItems]     = useState<LetterListItem[]>(sent.items);
  const [receivedHasMore, setReceivedHasMore] = useState(received.hasMore);
  const [sentHasMore,     setSentHasMore]     = useState(sent.hasMore);

  const [loadingMore, startLoadMore] = useTransition();
  const [recipientsModal, setRecipientsModal] = useState<{ subject: string; names: string[] } | null>(null);

  const items       = tab === "sent" ? sentItems : receivedItems;
  const unreadCount = initialUnreadCount;

  const filtered = items.filter((l) => {
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const matchSubject = l.subject.toLowerCase().includes(q);
      const matchSender  = tab === "received" && l.senderName.toLowerCase().includes(q);
      const matchRecip   = tab === "sent" && l.recipientNames.some((n) => n.toLowerCase().includes(q));
      if (!matchSubject && !matchSender && !matchRecip) return false;
    }
    if (tab === "received" && readFilter !== "all") {
      if (readFilter === "read"   && !l.isRead) return false;
      if (readFilter === "unread" &&  l.isRead) return false;
    }
    return true;
  });

  function handleTabChange(t: "received" | "sent") {
    setTab(t);
    setSearch("");
    setReadFilter("all");
  }

  function handleLoadMore() {
    startLoadMore(async () => {
      if (tab === "received") {
        const result = await getReceivedLetters({ offset: receivedItems.length, limit: 20 });
        setReceivedItems((prev) => [...prev, ...result.items]);
        setReceivedHasMore(result.hasMore);
      } else {
        const result = await getSentLetters({ offset: sentItems.length, limit: 20 });
        setSentItems((prev) => [...prev, ...result.items]);
        setSentHasMore(result.hasMore);
      }
    });
  }

  const hasMore = tab === "received" ? receivedHasMore : sentHasMore;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Албан захидал</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Ирсэн болон илгээсэн захидлууд</p>
        </div>
        <Link
          href="/letters/new"
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          Захидал бичих
        </Link>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 rounded-lg border border-border bg-muted/30 p-1 w-fit">
        {(["received", "sent"] as const).map((t) => (
          <button
            key={t}
            onClick={() => handleTabChange(t)}
            className={`flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
              tab === t
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t === "received" ? <Mail className="h-4 w-4" /> : <Send className="h-4 w-4" />}
            {t === "received" ? "Ирсэн" : "Илгээсэн"}
            {t === "received" && unreadCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                {unreadCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Search + filter */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === "received" ? "Гарчиг, илгээгчээр хайх..." : "Гарчиг, хүлээн авагчаар хайх..."}
            className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        {tab === "received" && (
          <select
            value={readFilter}
            onChange={(e) => setReadFilter(e.target.value as ReadFilter)}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="all">Бүгд</option>
            <option value="unread">Уншаагүй</option>
            <option value="read">Уншсан</option>
          </select>
        )}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
          <Mail className="mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="text-sm font-medium text-muted-foreground">
            {search.trim() || readFilter !== "all"
              ? "Хайлтад тохирох захидал байхгүй"
              : tab === "received"
              ? "Ирсэн захидал байхгүй"
              : "Илгээсэн захидал байхгүй"}
          </p>
        </div>
      ) : (
        <>
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {filtered.map((letter) => {
              const unread        = tab === "received" && !letter.isRead && !letter.isReplyThread;
              const isReplyThread = letter.isReplyThread;

              // Avatar source
              const avatarName = tab === "received"
                ? letter.senderName
                : (letter.recipientNames[0] ?? letter.senderName);
              const avatarUrl  = tab === "received"
                ? letter.senderAvatar
                : letter.recipientFirstAvatar;

              return (
                <Link
                  key={`${letter.id}-${isReplyThread ? "reply" : "reg"}`}
                  href={`/letters/${letter.id}`}
                  className="flex items-start gap-4 px-5 py-4 transition-colors hover:bg-muted/40"
                >
                  {/* Avatar */}
                  <LetterAvatar
                    name={avatarName}
                    avatarUrl={avatarUrl}
                    highlight={isReplyThread}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <p className={`truncate text-sm ${unread ? "font-semibold text-foreground" : "font-medium text-foreground/80"}`}>
                          {letter.subject}
                        </p>
                        {isReplyThread && (
                          <span className="shrink-0 inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-900/30 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            Хариу
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {formatDateTime(letter.sentAt)}
                      </span>
                    </div>

                    <div className="mt-0.5">
                      {tab === "received" ? (
                        isReplyThread ? (
                          <p className="text-xs text-muted-foreground">Таны захидалд хариу ирлээ</p>
                        ) : (
                          <p className="text-xs text-muted-foreground">Илгээгч: {letter.senderName}</p>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            if (letter.recipientNames.length > 0) {
                              e.preventDefault();
                              e.stopPropagation();
                              setRecipientsModal({ subject: letter.subject, names: letter.recipientNames });
                            }
                          }}
                          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors group"
                        >
                          <Users className="h-3 w-3 shrink-0 opacity-70 group-hover:opacity-100" />
                          <span className={letter.recipientNames.length > 0 ? "group-hover:underline" : ""}>
                            {recipientLabel(letter.recipientNames, letter.recipientCount)}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {unread && (
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                  )}
                </Link>
              );
            })}
          </div>

          {/* Load more */}
          {hasMore && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="rounded-lg border border-border bg-background px-5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                {loadingMore ? "Ачааллаж байна..." : "Цааш ачаалах"}
              </button>
            </div>
          )}
        </>
      )}

      {/* Recipients modal */}
      {recipientsModal && (
        <RecipientsModal
          subject={recipientsModal.subject}
          names={recipientsModal.names}
          onClose={() => setRecipientsModal(null)}
        />
      )}
    </div>
  );
}
