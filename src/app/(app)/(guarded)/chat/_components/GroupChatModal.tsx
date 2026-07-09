"use client";

import { useState, useTransition } from "react";
import { Search, X, Users } from "lucide-react";
import { toast } from "sonner";
import { createGroupConversation } from "@/server/actions/chat-group";
import type { OrgUserForChat } from "@/server/actions/chat";

interface Props {
  open: boolean;
  onClose: () => void;
  users: OrgUserForChat[];
  onCreated: (conversationId: string) => void;
}

export function GroupChatModal({ open, onClose, users, onCreated }: Props) {
  const [name,       setName]       = useState("");
  const [search,     setSearch]     = useState("");
  const [selected,   setSelected]   = useState<Set<string>>(new Set());
  const [isPending,  startTransition] = useTransition();

  if (!open) return null;

  const filtered = users.filter((u) => {
    const full = `${u.lastName} ${u.firstName}`.toLowerCase();
    return full.includes(search.toLowerCase());
  });

  function toggle(userId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId); else next.add(userId);
      return next;
    });
  }

  function handleClose() {
    setName(""); setSearch(""); setSelected(new Set());
    onClose();
  }

  function handleCreate() {
    if (!name.trim())      { toast.error("Групп нэр оруулна уу."); return; }
    if (selected.size < 1) { toast.error("Дор хаяж нэг гишүүн сонгоно уу."); return; }

    startTransition(async () => {
      const result = await createGroupConversation(name.trim(), Array.from(selected));
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Групп чат үүсгэлээ.");
      handleClose();
      onCreated(result.data.conversationId);
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
    >
      <div className="bg-card rounded-xl border border-border shadow-xl w-full max-w-sm overflow-hidden flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground">Шинэ групп чат</h3>
          </div>
          <button
            onClick={handleClose}
            className="rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Group name */}
        <div className="px-4 py-3 border-b border-border shrink-0">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Групп нэр..."
            maxLength={100}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
          />
        </div>

        {/* Search members */}
        <div className="px-3 py-2 border-b border-border shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Гишүүн хайх..."
              className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
            />
          </div>
          {selected.size > 0 && (
            <p className="mt-1.5 text-[11px] text-muted-foreground">{selected.size} гишүүн сонгогдсон</p>
          )}
        </div>

        {/* User list */}
        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">Хэрэглэгч олдсонгүй.</p>
          ) : (
            filtered.map((u) => {
              const isSelected = selected.has(u.id);
              return (
                <button
                  key={u.id}
                  onClick={() => toggle(u.id)}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-muted/60 transition-colors text-left"
                >
                  <div className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-sm font-semibold transition-colors ${isSelected ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary"}`}>
                    {isSelected ? "✓" : u.lastName.charAt(0)}
                  </div>
                  <span className="text-sm text-foreground">{u.lastName} {u.firstName}</span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-border shrink-0">
          <button
            onClick={handleCreate}
            disabled={isPending || !name.trim() || selected.size === 0}
            className="w-full rounded-lg bg-primary py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isPending ? "Үүсгэж байна..." : "Групп үүсгэх"}
          </button>
        </div>
      </div>
    </div>
  );
}
