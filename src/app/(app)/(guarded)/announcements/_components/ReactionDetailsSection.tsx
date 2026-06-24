import { SmilePlus } from "lucide-react";
import { getReactionDetails } from "@/server/actions/announcements";
import {
  REACTION_TYPES,
  REACTION_EMOJIS,
  REACTION_LABELS,
  type ReactionType,
} from "@/db/schema/announcements";

interface Props {
  announcementId: string;
}

export async function ReactionDetailsSection({ announcementId }: Props) {
  const details = await getReactionDetails(announcementId);
  if (!details || details.length === 0) return null;

  const grouped = Object.fromEntries(
    REACTION_TYPES.map((t) => [t, details.filter((d) => d.reactionType === t)]),
  ) as Record<ReactionType, typeof details>;

  const activeTypes = REACTION_TYPES.filter((t) => grouped[t].length > 0);

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b border-border bg-muted/30">
        <SmilePlus className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-semibold text-foreground">Reaction дэлгэрэнгүй</span>
        <span className="ml-auto text-xs text-muted-foreground">Нийт {details.length}</span>
      </div>
      <div className="divide-y divide-border">
        {activeTypes.map((type) => (
          <div key={type} className="px-5 py-3">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-base leading-none">{REACTION_EMOJIS[type]}</span>
              <span className="text-xs font-semibold text-foreground">{REACTION_LABELS[type]}</span>
              <span className="text-xs text-muted-foreground">({grouped[type].length})</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {grouped[type].map((d) => (
                <span
                  key={d.userId}
                  className="inline-block rounded-full bg-muted px-2.5 py-0.5 text-xs text-foreground"
                >
                  {d.name}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
