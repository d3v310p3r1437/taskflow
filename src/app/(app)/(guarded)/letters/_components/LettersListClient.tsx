"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail, Send, MailOpen, Search, Plus } from "lucide-react";
import { formatDateTime } from "@/lib/utils/format";
import type { LetterListItem } from "@/server/actions/letters";

type ReadFilter = "all" | "read" | "unread";

interface Props {
  received:   LetterListItem[];
  sent:       LetterListItem[];
  initialTab: "received" | "sent";
}

export function LettersListClient({ received, sent, initialTab }: Props) {
  const [tab, setTab]             = useState<"received" | "sent">(initialTab);
  const [search, setSearch]       = useState("");
  const [readFilter, setReadFilter] = useState<ReadFilter>("all");

  const items       = tab === "sent" ? sent : received;
  const unreadCount = received.filter((l) => !l.isRead).length;

  const filtered = items.filter((l) => {
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const matchSubject = l.subject.toLowerCase().includes(q);
      const matchSender  = tab === "received" && l.senderName.toLowerCase().includes(q);
      if (!matchSubject && !matchSender) return false;
    }
    if (tab === "received" && readFilter !== "all") {
      if (readFilter === "read"   && !l.isRead) return false;
      if (readFilter === "unread" &&  l.isRead) return false;
    }
    return true;
  });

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
            onClick={() => { setTab(t); setSearch(""); setReadFilter("all"); }}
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
            placeholder={tab === "received" ? "Гарчиг, илгээгчээр хайх..." : "Гарчгаар хайх..."}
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
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {filtered.map((letter) => {
            const unread = tab === "received" && !letter.isRead;
            return (
              <Link
                key={letter.id}
                href={`/letters/${letter.id}`}
                className="flex items-start gap-4 px-5 py-4 transition-colors hover:bg-muted/40"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
                  {unread ? (
                    <Mail className="h-4 w-4 text-primary" />
                  ) : (
                    <MailOpen className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className={`truncate text-sm ${unread ? "font-semibold text-foreground" : "font-medium text-foreground/80"}`}>
                      {letter.subject}
                    </p>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatDateTime(letter.sentAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {tab === "received"
                      ? `Илгээгч: ${letter.senderName}`
                      : `${letter.recipientCount} хүнд илгээгдсэн`}
                  </p>
                </div>
                {unread && (
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
