"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { SmilePlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { toggleReaction } from "@/server/actions/feed";
import type { FeedReactionSummary } from "@/server/actions/feed";
import { EMOJI_CATEGORIES } from "../../chat/_components/emoji-categories";

const PICKER_HEIGHT = 300;
const PICKER_WIDTH  = 288; // w-72

type PickerAnchor = { left: number; top?: number; bottom?: number };

interface Props {
  postId:             string;
  reactions:          FeedReactionSummary[];
  currentUserId:      string;
  onReactionsUpdated: (reactions: FeedReactionSummary[]) => void;
}

// ── Tooltip ───────────────────────────────────────────────────

function buildTooltip(r: FeedReactionSummary, currentUserId: string): string {
  const names = r.userIds.map((uid, i) =>
    uid === currentUserId ? "Та" : (r.reactorNames[i] ?? uid)
  );
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} болон бусад ${names.length - 3}`;
}

function ReactionBadge({
  r,
  currentUserId,
  onToggle,
}: {
  r:             FeedReactionSummary;
  currentUserId: string;
  onToggle:      (emoji: string) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const [tipAbove, setTipAbove] = useState(false);

  const reacted = r.userIds.includes(currentUserId);

  function handleMouseEnter() {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setTipAbove(window.innerHeight - rect.bottom < 80);
    }
    setHovered(true);
  }

  return (
    <div className="relative" onMouseEnter={handleMouseEnter} onMouseLeave={() => setHovered(false)}>
      <button
        ref={ref}
        onClick={() => onToggle(r.emoji)}
        className={cn(
          "flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs border transition-colors",
          reacted
            ? "bg-primary/15 border-primary/40 text-primary"
            : "bg-muted border-border text-foreground hover:bg-muted/70",
        )}
      >
        <span>{r.emoji}</span>
        <span className="font-medium tabular-nums">{r.count}</span>
      </button>

      {hovered && (
        <div
          className={cn(
            "pointer-events-none absolute z-50 whitespace-nowrap rounded-lg bg-popover border border-border px-2.5 py-1.5 text-[11px] text-foreground shadow-lg",
            tipAbove ? "bottom-full mb-1" : "top-full mt-1",
            "left-0",
          )}
        >
          <p className="font-medium">{r.emoji} дарсан:</p>
          <p className="text-muted-foreground mt-0.5">{buildTooltip(r, currentUserId)}</p>
        </div>
      )}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────

export function FeedReactionBar({ postId, reactions, currentUserId, onReactionsUpdated }: Props) {
  const [pickerOpen,  setPickerOpen]  = useState(false);
  const [activeTab,   setActiveTab]   = useState("frequent");
  const [searchQuery, setSearchQuery] = useState("");
  const [anchor,      setAnchor]      = useState<PickerAnchor | null>(null);
  const [isPending,   startTransition] = useTransition();
  const panelRef   = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    function onMouseDown(e: MouseEvent) {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      setPickerOpen(false);
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [pickerOpen]);

  function handleOpenPicker() {
    if (!pickerOpen && triggerRef.current) {
      // Portal + fixed байрлал: overflow-hidden картаас ангид гаргана
      const rect = triggerRef.current.getBoundingClientRect();
      const up   = window.innerHeight - rect.bottom < PICKER_HEIGHT;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - PICKER_WIDTH - 8));
      setAnchor(
        up
          ? { left, bottom: window.innerHeight - rect.top + 4 }
          : { left, top: rect.bottom + 4 },
      );
    }
    setPickerOpen((v) => !v);
    setSearchQuery("");
    setActiveTab("frequent");
  }

  function handleToggle(emoji: string) {
    if (isPending) return;
    setPickerOpen(false);
    startTransition(async () => {
      const result = await toggleReaction(postId, emoji);
      if (result.ok) {
        onReactionsUpdated(result.data.reactions);
      } else {
        toast.error(result.error);
      }
    });
  }

  const filteredEmojis = searchQuery.trim()
    ? EMOJI_CATEGORIES.flatMap((c) => [...c.emojis]).filter((e) => e.includes(searchQuery))
    : [...(EMOJI_CATEGORIES.find((c) => c.id === activeTab)?.emojis ?? [])];

  return (
    <div className="flex items-center gap-1 flex-wrap">
      {/* Existing reaction badges */}
      {reactions.map((r) => (
        <ReactionBadge
          key={r.emoji}
          r={r}
          currentUserId={currentUserId}
          onToggle={handleToggle}
        />
      ))}

      {/* Add reaction picker trigger */}
      <div className="relative">
        <button
          ref={triggerRef}
          onClick={handleOpenPicker}
          disabled={isPending}
          title="Emoji нэмэх"
          className={cn(
            "flex items-center justify-center h-6 w-6 rounded-full border border-border text-muted-foreground transition-colors",
            "hover:bg-muted hover:text-foreground",
            isPending && "opacity-50 cursor-not-allowed",
          )}
        >
          <SmilePlus className="h-3.5 w-3.5" />
        </button>

        {pickerOpen && anchor && createPortal(
          <div
            ref={panelRef}
            style={{ position: "fixed", left: anchor.left, top: anchor.top, bottom: anchor.bottom }}
            className="z-50 w-72 rounded-xl border border-border bg-popover shadow-xl"
          >
            {/* Search */}
            <div className="px-2 pt-2 pb-1">
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Хайх..."
                className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
                onClick={(e) => e.stopPropagation()}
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
                      onClick={() => handleToggle(em)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-muted transition-colors"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Category label */}
            {!searchQuery && (
              <div className="border-t border-border px-3 py-1">
                <p className="text-[10px] text-muted-foreground">
                  {EMOJI_CATEGORIES.find((c) => c.id === activeTab)?.title}
                </p>
              </div>
            )}
          </div>,
          document.body,
        )}
      </div>
    </div>
  );
}
