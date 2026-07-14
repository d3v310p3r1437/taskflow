"use client";

import { useState } from "react";
import type { FeedPostRow } from "@/server/actions/feed";
import { PostComposer } from "./PostComposer";
import { FeedList } from "./FeedList";

interface Props {
  initialPosts:  FeedPostRow[];
  initialCursor: string | null;
  currentUserId: string;
}

export function FeedPageClient({ initialPosts, initialCursor, currentUserId }: Props) {
  const [posts,  setPosts]  = useState<FeedPostRow[]>(initialPosts);
  const [cursor, setCursor] = useState<string | null>(initialCursor);

  function handlePostCreated(newPost: FeedPostRow) {
    setPosts((prev) => [newPost, ...prev]);
  }

  function handlePostDeleted(postId: string) {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  }

  function handleReactionsUpdated(postId: string, reactions: FeedPostRow["reactions"]) {
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, reactions } : p)));
  }

  function handleCommentCountChanged(postId: string, delta: number) {
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, commentCount: Math.max(0, p.commentCount + delta) } : p
      )
    );
  }

  function handleMoreLoaded(newPosts: FeedPostRow[], nextCursor: string | null) {
    setPosts((prev) => [...prev, ...newPosts]);
    setCursor(nextCursor);
  }

  function handlePollVoted(postId: string, myVoteOptionIds: string[]) {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId || !p.poll) return p;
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
      })
    );
  }

  // Find current user's avatar from posts where they are the author
  const currentUserPost = posts.find((p) => p.author?.id === currentUserId);
  const currentUserAvatarUrl = currentUserPost?.author?.avatarUrl ?? null;

  return (
    <div className="space-y-4">
      <PostComposer
        currentUserId={currentUserId}
        currentUserAvatarUrl={currentUserAvatarUrl}
        onPostCreated={handlePostCreated}
      />
      <FeedList
        posts={posts}
        cursor={cursor}
        currentUserId={currentUserId}
        onMoreLoaded={handleMoreLoaded}
        onPostDeleted={handlePostDeleted}
        onReactionsUpdated={handleReactionsUpdated}
        onCommentCountChanged={handleCommentCountChanged}
        onPollVoted={handlePollVoted}
      />
    </div>
  );
}
