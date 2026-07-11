"use client";

import { useState } from "react";
import { Mail, MailOpen, Users } from "lucide-react";
import { formatDateTime } from "@/lib/utils/format";
import type { LetterRecipientRow } from "@/server/actions/letters";

type Filter = "all" | "read" | "unread";

interface Props {
  recipients: LetterRecipientRow[];
}

export function LetterRecipientsSection({ recipients }: Props) {
  const [filter, setFilter] = useState<Filter>("all");

  const readCount  = recipients.filter((r) => r.readAt !== null).length;
  const total      = recipients.length;
  const percentage = total > 0 ? Math.round((readCount / total) * 100) : 0;

  const filtered = recipients.filter((r) => {
    if (filter === "read")   return r.readAt !== null;
    if (filter === "unread") return r.readAt === null;
    return true;
  });

  return (
    <div className="rounded-xl border border-border bg-card">
      {/* Header with stats */}
      <div className="border-b border-border px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">
              Хүлээн авагчид ({total})
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{readCount}/{total}</span>
              уншсан
              <span className="rounded-full bg-green-100 px-1.5 py-0.5 text-xs font-semibold text-green-700 dark:bg-green-900/40 dark:text-green-400">
                {percentage}%
              </span>
            </div>
            <div className="flex gap-0.5 rounded-md border border-border bg-muted/30 p-0.5">
              {(["all", "read", "unread"] as Filter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`rounded px-2.5 py-0.5 text-xs font-medium transition-colors ${
                    filter === f
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f === "all" ? "Бүгд" : f === "read" ? "Уншсан" : "Уншаагүй"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Progress bar */}
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-green-500 transition-all duration-300"
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>

      {/* Recipients list */}
      {filtered.length === 0 ? (
        <p className="px-6 py-4 text-sm text-muted-foreground">Тохирох бичлэг байхгүй</p>
      ) : (
        <div className="divide-y divide-border">
          {filtered.map((r) => (
            <div key={r.userId} className="flex items-center justify-between px-6 py-3">
              <div className="flex items-center gap-3">
                {r.readAt ? (
                  <MailOpen className="h-4 w-4 text-green-500" />
                ) : (
                  <Mail className="h-4 w-4 text-muted-foreground" />
                )}
                <span className="text-sm text-foreground">{r.name}</span>
              </div>
              <span className="text-xs text-muted-foreground">
                {r.readAt ? formatDateTime(r.readAt) : "Уншаагүй"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
