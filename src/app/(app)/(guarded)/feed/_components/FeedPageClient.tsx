"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { FeedPostRow, SidebarFeed } from "@/server/actions/feed";
import { PostComposer } from "./PostComposer";
import { FeedList } from "./FeedList";
import { FeedSidebar } from "./FeedSidebar";

type MobileTab = "post" | "kudos" | "auto" | "poll";

interface Props {
  initialPinned:  FeedPostRow[];
  initialPosts:   FeedPostRow[];
  initialCursor:  string | null;
  initialSidebar: SidebarFeed;
  currentUserId:  string;
}

const MOBILE_TABS: { key: MobileTab; label: string }[] = [
  { key: "post",  label: "Пост" },
  { key: "kudos", label: "🏆 Магтаал" },
  { key: "auto",  label: "📢 Автомат" },
  { key: "poll",  label: "📊 Санал" },
];

export function FeedPageClient({
  initialPinned,
  initialPosts,
  initialCursor,
  initialSidebar,
  currentUserId,
}: Props) {
  const [pinned,  setPinned]  = useState<FeedPostRow[]>(initialPinned);
  const [posts,   setPosts]   = useState<FeedPostRow[]>(initialPosts);
  const [cursor,  setCursor]  = useState<string | null>(initialCursor);
  const [sidebar, setSidebar] = useState<SidebarFeed>(initialSidebar);
  const [mobileTab, setMobileTab] = useState<MobileTab>("post");

  // ── Generic patch across every list a post could live in ──────
  function patchPost(postId: string, patch: (p: FeedPostRow) => FeedPostRow) {
    const apply = (list: FeedPostRow[]) => list.map((p) => (p.id === postId ? patch(p) : p));
    setPinned(apply);
    setPosts(apply);
    setSidebar((s) => ({ kudos: apply(s.kudos), auto: apply(s.auto), polls: apply(s.polls) }));
  }

  function removeEverywhere(postId: string) {
    const drop = (list: FeedPostRow[]) => list.filter((p) => p.id !== postId);
    setPinned(drop);
    setPosts(drop);
    setSidebar((s) => ({ kudos: drop(s.kudos), auto: drop(s.auto), polls: drop(s.polls) }));
  }

  // ── Create → route by type ────────────────────────────────────
  function handlePostCreated(newPost: FeedPostRow) {
    if (newPost.type === "kudos") {
      setSidebar((s) => ({ ...s, kudos: [newPost, ...s.kudos] }));
    } else if (newPost.type === "poll") {
      setSidebar((s) => ({ ...s, polls: [newPost, ...s.polls] }));
    } else {
      setPosts((prev) => [newPost, ...prev]);
    }
  }

  function handleReactionsUpdated(postId: string, reactions: FeedPostRow["reactions"]) {
    patchPost(postId, (p) => ({ ...p, reactions }));
  }

  function handleCommentCountChanged(postId: string, delta: number) {
    patchPost(postId, (p) => ({ ...p, commentCount: Math.max(0, p.commentCount + delta) }));
  }

  function handleMoreLoaded(newPosts: FeedPostRow[], nextCursor: string | null) {
    setPosts((prev) => [...prev, ...newPosts]);
    setCursor(nextCursor);
  }

  function handlePollVoted(postId: string, myVoteOptionIds: string[]) {
    patchPost(postId, (p) => {
      if (!p.poll) return p;
      const oldIds = new Set(p.poll.myVoteOptionIds);
      const newIds = new Set(myVoteOptionIds);
      const totalDelta = myVoteOptionIds.length - p.poll.myVoteOptionIds.length;
      return {
        ...p,
        poll: {
          ...p.poll,
          myVoteOptionIds,
          totalVotes: p.poll.totalVotes + totalDelta,
          options: p.poll.options.map((opt) => {
            const was = oldIds.has(opt.id);
            const now = newIds.has(opt.id);
            if (was === now) return opt;
            return { ...opt, voteCount: opt.voteCount + (now ? 1 : -1) };
          }),
        },
      };
    });
  }

  // ── Pin / unpin: move between pinned and regular lists ────────
  function handlePinToggled(postId: string, pin: boolean) {
    if (pin) {
      const target = posts.find((p) => p.id === postId);
      if (!target) return;
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setPinned((prev) => [{ ...target, isPinned: true }, ...prev]);
    } else {
      const target = pinned.find((p) => p.id === postId);
      if (!target) return;
      setPinned((prev) => prev.filter((p) => p.id !== postId));
      setPosts((prev) => {
        const next = [...prev, { ...target, isPinned: false }];
        next.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
            (a.id < b.id ? 1 : -1),
        );
        return next;
      });
    }
  }

  // Current user avatar (from any post they authored)
  const allPosts = [...pinned, ...posts, ...sidebar.kudos, ...sidebar.polls];
  const currentUserAvatarUrl = allPosts.find((p) => p.author?.id === currentUserId)?.author?.avatarUrl ?? null;

  return (
    <div>
      {/* Mobile view tabs (< lg) */}
      <div className="lg:hidden mb-4 flex rounded-lg border border-border bg-card p-1 text-sm">
        {MOBILE_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setMobileTab(t.key)}
            className={cn(
              "flex-1 rounded-md py-1.5 font-medium transition-colors",
              mobileTab === t.key ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Main column (~65%) */}
        <div className={cn("lg:col-span-8 space-y-4", mobileTab !== "post" && "hidden lg:block")}>
          <PostComposer
            currentUserId={currentUserId}
            currentUserAvatarUrl={currentUserAvatarUrl}
            onPostCreated={handlePostCreated}
          />
          <FeedList
            pinned={pinned}
            posts={posts}
            cursor={cursor}
            currentUserId={currentUserId}
            onMoreLoaded={handleMoreLoaded}
            onPostDeleted={removeEverywhere}
            onReactionsUpdated={handleReactionsUpdated}
            onCommentCountChanged={handleCommentCountChanged}
            onPollVoted={handlePollVoted}
            onPinToggled={handlePinToggled}
          />
        </div>

        {/* Side column (~35%) */}
        <div className={cn("lg:col-span-4 space-y-4", mobileTab === "post" && "hidden lg:block")}>
          <FeedSidebar
            sidebar={sidebar}
            currentUserId={currentUserId}
            mobileTab={mobileTab}
            onPostDeleted={removeEverywhere}
            onReactionsUpdated={handleReactionsUpdated}
            onCommentCountChanged={handleCommentCountChanged}
            onPollVoted={handlePollVoted}
          />
        </div>
      </div>
    </div>
  );
}
