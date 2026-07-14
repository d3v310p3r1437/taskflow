"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { EMOJI_CATEGORIES } from "@/lib/emoji-categories";

interface Props {
  open:      boolean;
  onSelect:  (emoji: string) => void;
  onClose:   () => void;
  /** Tailwind position classes for the popover. Default: above the trigger (bottom-full mb-2). */
  className?: string;
}

export function EmojiPicker({ open, onSelect, onClose, className }: Props) {
  const [activeTab,   setActiveTab]   = useState("frequent");
  const [searchQuery, setSearchQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setSearchQuery("");
    setActiveTab("frequent");
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open, onClose]);

  if (!open) return null;

  const filteredEmojis = searchQuery.trim()
    ? EMOJI_CATEGORIES.flatMap((c) => [...c.emojis]).filter((e) => e.includes(searchQuery))
    : [...EMOJI_CATEGORIES.find((c) => c.id === activeTab)!.emojis];

  return (
    <div
      ref={ref}
      className={cn(
        "absolute z-50 w-72 rounded-xl border border-border bg-popover shadow-xl",
        className ?? "bottom-full mb-2 left-0",
      )}
    >
      {/* Search */}
      <div className="px-2 pt-2 pb-1">
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Хайх..."
          className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
          onClick={(e) => e.stopPropagation()}
          autoFocus
        />
      </div>

      {/* Category tabs */}
      {!searchQuery && (
        <div className="flex border-b border-border px-1 gap-0.5">
          {EMOJI_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveTab(cat.id)}
              title={cat.title}
              className={cn(
                "flex-1 flex items-center justify-center py-1.5 text-base rounded-t-md transition-colors",
                activeTab === cat.id ? "bg-muted" : "hover:bg-muted/50",
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>
      )}

      {/* Emoji grid */}
      <div className="h-44 overflow-y-auto p-1.5">
        {filteredEmojis.length === 0 ? (
          <p className="text-center text-xs text-muted-foreground py-6">Олдсонгүй</p>
        ) : (
          <div className="grid grid-cols-8 gap-0.5">
            {filteredEmojis.map((em, i) => (
              <button
                key={`${em}-${i}`}
                onClick={() => { onSelect(em); onClose(); }}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-muted transition-colors"
              >
                {em}
              </button>
            ))}
          </div>
        )}
      </div>

      {!searchQuery && (
        <div className="border-t border-border px-3 py-1">
          <p className="text-[10px] text-muted-foreground">
            {EMOJI_CATEGORIES.find((c) => c.id === activeTab)?.title}
          </p>
        </div>
      )}
    </div>
  );
}
