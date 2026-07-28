"use client";

import { cn } from "@/lib/utils";
import type { FeedPostRow, SidebarFeed } from "@/server/actions/feed";
import { KudosCard } from "./KudosCard";
import { AutoCelebrationCard } from "./AutoCelebrationCard";
import { PollCard } from "./PollCard";

type MobileTab = "post" | "kudos" | "auto" | "poll";

interface Props {
  sidebar:               SidebarFeed;
  currentUserId:         string;
  mobileTab:             MobileTab;
  onPostDeleted:         (postId: string) => void;
  onReactionsUpdated:    (postId: string, reactions: FeedPostRow["reactions"]) => void;
  onCommentCountChanged: (postId: string, delta: number) => void;
  onPollVoted:           (postId: string, myVoteOptionIds: string[]) => void;
}

export function FeedSidebar({
  sidebar,
  currentUserId,
  mobileTab,
  onPostDeleted,
  onReactionsUpdated,
  onCommentCountChanged,
  onPollVoted,
}: Props) {
  // Section харагдац:
  //  мобайл (<lg): зөвхөн идэвхтэй таб харагдана.
  //  дэлгэц (lg+): хоосон биш хэсгүүд бүгд харагдана (хоосныг нууна).
  function sectionClass(key: MobileTab, empty: boolean): string {
    return cn(
      mobileTab === key ? "block" : "hidden",
      empty ? "lg:hidden" : "lg:block",
    );
  }

  function cardProps(post: FeedPostRow) {
    return {
      post,
      currentUserId,
      compact: true,
      onDeleted:             () => onPostDeleted(post.id),
      onReactionsUpdated:    (reactions: FeedPostRow["reactions"]) => onReactionsUpdated(post.id, reactions),
      onCommentCountChanged: (delta: number) => onCommentCountChanged(post.id, delta),
    };
  }

  const heading = (icon: string, label: string) => (
    <div className="flex items-center gap-1.5 px-1 text-sm font-semibold text-foreground/80">
      <span>{icon}</span>
      {label}
    </div>
  );

  const emptyNote = (text: string) => (
    <p className="px-1 text-xs text-muted-foreground">{text}</p>
  );

  return (
    <>
      {/* 🏆 Магтаал */}
      <section className={cn("space-y-2", sectionClass("kudos", sidebar.kudos.length === 0))}>
        {heading("🏆", "Магтаал")}
        {sidebar.kudos.length === 0
          ? emptyNote("Магтаал алга байна.")
          : sidebar.kudos.map((p) => (
              <KudosCard key={p.id} {...cardProps(p)} />
            ))}
      </section>

      {/* 📢 Автомат */}
      <section className={cn("space-y-2", sectionClass("auto", sidebar.auto.length === 0))}>
        {heading("📢", "Автомат")}
        {sidebar.auto.length === 0
          ? emptyNote("Одоогоор алга байна.")
          : sidebar.auto.map((p) => (
              <AutoCelebrationCard key={p.id} {...cardProps(p)} />
            ))}
      </section>

      {/* 📊 Санал */}
      <section className={cn("space-y-2", sectionClass("poll", sidebar.polls.length === 0))}>
        {heading("📊", "Санал")}
        {sidebar.polls.length === 0
          ? emptyNote("Идэвхтэй санал алга байна.")
          : sidebar.polls.map((p) => (
              <PollCard key={p.id} {...cardProps(p)} onPollVoted={onPollVoted} />
            ))}
      </section>
    </>
  );
}
