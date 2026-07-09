"use client";

import { useState, useRef, useEffect } from "react";
import { cn } from "@/lib/utils";
import type { ReactionSummary } from "@/server/actions/chat";

const EMOJI_CATEGORIES = [
  {
    id: "frequent",
    label: "🔥",
    title: "Нийтлэг",
    emojis: ["👍", "❤️", "😂", "😮", "😢", "🔥", "👏", "🎉", "😊", "🥰", "😎", "🤔", "🤣", "💯", "✅", "🙏", "😍", "🥳", "💪", "🫡"],
  },
  {
    id: "smileys",
    label: "😀",
    title: "Смайл",
    emojis: [
      "😀", "😁", "😂", "🤣", "😃", "😄", "😅", "😆", "😉", "😊",
      "😋", "😎", "😍", "😘", "🥰", "😗", "😙", "🤗", "🤔", "🤨",
      "😐", "😑", "😶", "🙄", "😏", "😣", "😥", "😮", "🤐", "😯",
      "😪", "😫", "🥱", "😴", "😌", "😛", "😜", "😝", "🤤", "😒",
      "😓", "😔", "😕", "🙃", "🤑", "😲", "🙁", "😖", "😞", "😟",
      "😤", "😢", "😭", "😦", "😧", "😨", "😩", "🤯", "😬", "😰",
      "😱", "🥵", "🥶", "😳", "🤪", "😵", "😡", "😠", "🤬", "😷",
      "🤒", "🤕", "🤢", "🤮", "🤧", "😇", "🥳", "🥺", "🤠", "🤡",
      "🤥", "🤫", "🤭", "🧐", "🤓", "😈", "👿", "💀", "☠️", "🤖",
    ],
  },
  {
    id: "people",
    label: "👋",
    title: "Хүн",
    emojis: [
      "👋", "🤚", "🖐️", "✋", "🖖", "👌", "🤌", "🤏", "✌️", "🤞",
      "🤟", "🤘", "👈", "👉", "👆", "👇", "☝️", "👍", "👎", "✊",
      "👊", "🤛", "🤜", "👏", "🙌", "🤲", "🤝", "🙏", "✍️", "💪",
      "🦾", "🦵", "🦶", "👂", "👃", "👀", "👅", "👄", "🫀", "🧠",
      "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "🤎", "💔",
      "💕", "💞", "💓", "💗", "💖", "💘", "💝", "💟", "💯", "🫶",
    ],
  },
  {
    id: "nature",
    label: "🐶",
    title: "Байгаль",
    emojis: [
      "🐶", "🐱", "🐭", "🐹", "🐰", "🦊", "🐻", "🐼", "🐨", "🐯",
      "🦁", "🐮", "🐷", "🐸", "🐵", "🙈", "🙉", "🙊", "🐔", "🐧",
      "🐦", "🦆", "🦅", "🦉", "🦇", "🐺", "🦋", "🐛", "🐝", "🐞",
      "🌸", "🌺", "🌻", "🌹", "🌷", "🌱", "🌲", "🌳", "🌴", "🌵",
      "🍀", "🍁", "🍂", "🍃", "🌾", "🍄", "🌊", "🌈", "⭐", "🌟",
      "💫", "✨", "⚡", "🔥", "🌙", "☀️", "⛄", "❄️", "🌊", "💧",
    ],
  },
  {
    id: "food",
    label: "🍎",
    title: "Хоол",
    emojis: [
      "🍎", "🍊", "🍋", "🍇", "🍓", "🍒", "🍑", "🥭", "🍍", "🥥",
      "🥝", "🍅", "🍆", "🥑", "🥦", "🌽", "🥕", "🍔", "🍕", "🌮",
      "🌯", "🥙", "🍜", "🍝", "🍣", "🍱", "🍛", "🍚", "🍙", "🍘",
      "🧀", "🥚", "🍳", "🥞", "🧇", "🥓", "🍗", "🍖", "🌭", "🥪",
      "🍦", "🍨", "🍧", "🎂", "🍰", "🧁", "🍩", "🍪", "🍫", "🍬",
      "🍭", "🍿", "☕", "🍵", "🧋", "🍺", "🍸", "🍹", "🥂", "🍾",
    ],
  },
  {
    id: "symbols",
    label: "💯",
    title: "Тэмдэг",
    emojis: [
      "🎉", "🎊", "🎈", "🎁", "🏆", "🥇", "🥈", "🥉", "🏅", "🎖️",
      "✅", "❌", "⚠️", "🆘", "💯", "🔔", "💡", "📢", "🎵", "🎶",
      "🚀", "✈️", "🚗", "🏠", "🌍", "📱", "💻", "📷", "📚", "✏️",
      "💰", "💵", "💳", "🔑", "🔒", "⚙️", "🔧", "📝", "🔍", "📊",
      "📈", "📉", "📌", "📍", "🎯", "🎮", "🕹️", "🎲", "♟️", "🃏",
      "🏋️", "⚽", "🏀", "🎾", "⚾", "🏈", "🏐", "🎱", "🏊", "🚴",
    ],
  },
];

interface Props {
  messageId: string;
  reactions: ReactionSummary[];
  currentUserId: string;
  isMine: boolean;
  onToggle: (messageId: string, emoji: string) => void;
}

export function ReactionBar({ messageId, reactions, currentUserId, isMine, onToggle }: Props) {
  const [pickerOpen,   setPickerOpen]   = useState(false);
  const [activeTab,    setActiveTab]    = useState("frequent");
  const [searchQuery,  setSearchQuery]  = useState("");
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

  function handleOpen() {
    setPickerOpen((p) => !p);
    setSearchQuery("");
    setActiveTab("frequent");
  }

  const filteredEmojis = searchQuery.trim()
    ? EMOJI_CATEGORIES.flatMap((c) => c.emojis).filter((e) =>
        // basic search: match by position in flat list (emoji search by text is complex without a library)
        e.includes(searchQuery)
      )
    : (EMOJI_CATEGORIES.find((c) => c.id === activeTab)?.emojis ?? []);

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

      {/* Add reaction button + picker */}
      <div className="relative" ref={pickerRef}>
        <button
          onClick={handleOpen}
          className="flex h-5 w-5 items-center justify-center rounded-full border border-border text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors opacity-0 group-hover/msg:opacity-100"
          title="Emoji нэмэх"
        >
          +
        </button>

        {pickerOpen && (
          <div className={cn(
            "absolute z-40 bottom-7 w-72 rounded-xl border border-border bg-popover shadow-xl",
            isMine ? "right-0" : "left-0",
          )}>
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

            {/* Tabs */}
            {!searchQuery && (
              <div className="flex border-b border-border px-1 gap-0.5">
                {EMOJI_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setActiveTab(cat.id)}
                    title={cat.title}
                    className={cn(
                      "flex-1 flex items-center justify-center py-1.5 text-base rounded-t-md transition-colors",
                      activeTab === cat.id
                        ? "bg-muted"
                        : "hover:bg-muted/50"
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
                      onClick={() => { onToggle(messageId, em); setPickerOpen(false); }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-muted transition-colors"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Active tab label */}
            {!searchQuery && (
              <div className="border-t border-border px-3 py-1">
                <p className="text-[10px] text-muted-foreground">
                  {EMOJI_CATEGORIES.find((c) => c.id === activeTab)?.title}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
