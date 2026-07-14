"use client";

import { useEffect, useRef, useState } from "react";
import { getFeed } from "@/server/actions/feed";
import type { FeedPostRow } from "@/server/actions/feed";
import { FeedPost } from "./FeedPost";
import { Loader2 } from "lucide-react";

interface Props {
  posts:         FeedPostRow[];
  cursor:        string | null;
  currentUserId: string;
  onMoreLoaded:          (newPosts: FeedPostRow[], nextCursor: string | null) => void;
  onPostDeleted:         (postId: string) => void;
  onReactionsUpdated:    (postId: string, reactions: FeedPostRow["reactions"]) => void;
  onCommentCountChanged: (postId: string, delta: number) => void;
  onPollVoted:           (postId: string, myVoteOptionIds: string[]) => void;
}

export function FeedList({
  posts,
  cursor,
  currentUserId,
  onMoreLoaded,
  onPostDeleted,
  onReactionsUpdated,
  onCommentCountChanged,
  onPollVoted,
}: Props) {
  const [isLoading, setIsLoading] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const hasMore = cursor !== null;

  useEffect(() => {
    if (!hasMore) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isLoading) {
          loadMore();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMore, isLoading, cursor]);

  async function loadMore() {
    if (isLoading || !cursor) return;
    setIsLoading(true);
    const result = await getFeed(cursor);
    setIsLoading(false);
    if (result.ok) {
      onMoreLoaded(result.data.posts, result.data.nextCursor);
    }
  }

  if (posts.length === 0 && !isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
        <div className="text-5xl">📭</div>
        <p className="text-muted-foreground text-sm">
          Одоогоор пост байхгүй байна.
          <br />
          Та эхний пост бичих үү?
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {posts.map((post) => (
        <FeedPost
          key={post.id}
          post={post}
          currentUserId={currentUserId}
          onDeleted={() => onPostDeleted(post.id)}
          onReactionsUpdated={(reactions) => onReactionsUpdated(post.id, reactions)}
          onCommentCountChanged={(delta) => onCommentCountChanged(post.id, delta)}
          onPollVoted={onPollVoted}
        />
      ))}

      {/* Infinite scroll sentinel */}
      {hasMore && (
        <div ref={sentinelRef} className="flex justify-center py-4">
          {isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
        </div>
      )}
    </div>
  );
}
