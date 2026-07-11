import Link from "next/link";
import { Mail, Send, Plus, MailOpen } from "lucide-react";
import { getReceivedLetters, getSentLetters } from "@/server/actions/letters";
import { formatDateTime } from "@/lib/utils/format";

interface Props {
  searchParams: Promise<{ tab?: string }>;
}

export default async function LettersPage({ searchParams }: Props) {
  const sp  = await searchParams;
  const tab = sp.tab === "sent" ? "sent" : "received";

  const [received, sent] = await Promise.all([
    getReceivedLetters(),
    getSentLetters(),
  ]);

  const items = tab === "sent" ? sent : received;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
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
        <Link
          href="/letters?tab=received"
          className={`flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
            tab === "received"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Mail className="h-4 w-4" />
          Ирсэн
          {received.filter((l) => !l.isRead).length > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {received.filter((l) => !l.isRead).length}
            </span>
          )}
        </Link>
        <Link
          href="/letters?tab=sent"
          className={`flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
            tab === "sent"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Send className="h-4 w-4" />
          Илгээсэн
        </Link>
      </div>

      {/* List */}
      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
          <Mail className="mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="text-sm font-medium text-muted-foreground">
            {tab === "received" ? "Ирсэн захидал байхгүй" : "Илгээсэн захидал байхгүй"}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {items.map((letter) => {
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
