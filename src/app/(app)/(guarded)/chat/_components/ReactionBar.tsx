"use client";

import { useState, useRef, useEffect } from "react";
import { cn } from "@/lib/utils";
import type { ReactionSummary } from "@/server/actions/chat";

const EMOJI_SET = ["👍", "❤️", "😂", "😮", "😢", "🔥", "👏", "🎉"];

interface Props {
  messageId: string;
  reactions: ReactionSummary[];
  currentUserId: string;
  isMine: boolean;
  onToggle: (messageId: string, emoji: string) => void;
}

export function ReactionBar({ messageId, reactions, currentUserId, isMine, onToggle }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    function handleClick(e: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [pickerOpen]);

  return (
    <div className={cn("flex items-center gap-1 flex-wrap mt-0.5", isMine ? "justify-end" : "justify-start")}>
      {/* Existing reactions */}
      {reactions.map((r) => {
        const reacted = r.userIds.includes(currentUserId);
        return (
          <button
            key={r.emoji}
            onClick={() => onToggle(messageId, r.emoji)}
            className={cn(
              "flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs transition-colors border",
              reacted
                ? "bg-primary/15 border-primary/40 text-primary"
                : "bg-muted border-border text-foreground hover:bg-muted/70"
            )}
          >
            <span>{r.emoji}</span>
            <span className="font-medium">{r.count}</span>
          </button>
        );
      })}

      {/* Add reaction button */}
      <div className="relative" ref={pickerRef}>
        <button
          onClick={() => setPickerOpen((p) => !p)}
          className="flex h-5 w-5 items-center justify-center rounded-full border border-border text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors opacity-0 group-hover/msg:opacity-100"
          title="Emoji нэмэх"
        >
          +
        </button>

        {pickerOpen && (
          <div className={cn(
            "absolute z-30 bottom-7 flex gap-1 rounded-xl border border-border bg-popover p-1.5 shadow-lg",
            isMine ? "right-0" : "left-0",
          )}>
            {EMOJI_SET.map((em) => (
              <button
                key={em}
                onClick={() => { onToggle(messageId, em); setPickerOpen(false); }}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-base hover:bg-muted transition-colors"
              >
                {em}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
