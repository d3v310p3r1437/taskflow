"use client";

import { useState } from "react";
import { Search, X } from "lucide-react";
import type { OrgUserForChat } from "@/server/actions/chat";

interface Props {
  open: boolean;
  onClose: () => void;
  users: OrgUserForChat[];
  onSelect: (userId: string) => void;
}

export function NewChatModal({ open, onClose, users, onSelect }: Props) {
  const [search, setSearch] = useState("");

  if (!open) return null;

  const filtered = users.filter((u) => {
    const name = `${u.lastName} ${u.firstName}`.toLowerCase();
    return name.includes(search.toLowerCase());
  });

  function handleSelect(userId: string) {
    setSearch("");
    onSelect(userId);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-card rounded-xl border border-border shadow-xl w-full max-w-sm overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h3 className="text-sm font-semibold text-foreground">Шинэ чат эхлүүлэх</h3>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search */}
        <div className="px-3 py-2 border-b border-border">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ажилтан хайх..."
              className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
            />
          </div>
        </div>

        {/* User list */}
        <div className="max-h-72 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Хэрэглэгч олдсонгүй.
            </p>
          ) : (
            filtered.map((u) => (
              <button
                key={u.id}
                onClick={() => handleSelect(u.id)}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-muted/60 transition-colors text-left"
              >
                <div className="h-8 w-8 shrink-0 rounded-full bg-primary/15 flex items-center justify-center text-sm font-semibold text-primary">
                  {u.lastName.charAt(0)}
                </div>
                <span className="text-sm text-foreground">
                  {u.lastName} {u.firstName}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
