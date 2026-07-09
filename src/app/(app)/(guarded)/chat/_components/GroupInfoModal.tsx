"use client";

import { useState, useTransition, useEffect } from "react";
import { X, Pencil, UserPlus, UserMinus, LogOut, Trash2, Check, Users } from "lucide-react";
import { toast } from "sonner";
import {
  getGroupMembers,
  addGroupMember,
  removeGroupMember,
  updateGroupName,
  leaveGroup,
  deleteGroup,
  type GroupMember,
} from "@/server/actions/chat-group";
import type { OrgUserForChat } from "@/server/actions/chat";

interface Props {
  open: boolean;
  onClose: () => void;
  conversationId: string;
  groupName: string;
  currentUserId: string;
  orgUsers: OrgUserForChat[];
  onLeft: () => void;
  onDeleted: () => void;
  onNameUpdated: (name: string) => void;
}

export function GroupInfoModal({
  open, onClose, conversationId, groupName, currentUserId, orgUsers, onLeft, onDeleted, onNameUpdated,
}: Props) {
  const [members,       setMembers]       = useState<GroupMember[]>([]);
  const [loading,       setLoading]       = useState(false);
  const [editingName,   setEditingName]   = useState(false);
  const [draftName,     setDraftName]     = useState(groupName);
  const [addingMember,  setAddingMember]  = useState(false);
  const [memberSearch,  setMemberSearch]  = useState("");
  const [isPending,     startTransition]  = useTransition();

  useEffect(() => { setDraftName(groupName); }, [groupName]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    getGroupMembers(conversationId).then((res) => {
      setLoading(false);
      if (res.ok) setMembers(res.data);
    });
  }, [open, conversationId]);

  const myRole = members.find((m) => m.userId === currentUserId)?.role ?? "member";
  const isAdmin = myRole === "admin";

  const nonMembers = orgUsers.filter((u) =>
    !members.some((m) => m.userId === u.id) &&
    `${u.lastName} ${u.firstName}`.toLowerCase().includes(memberSearch.toLowerCase())
  );

  function handleSaveName() {
    if (!draftName.trim()) return;
    startTransition(async () => {
      const res = await updateGroupName(conversationId, draftName.trim());
      if (!res.ok) { toast.error(res.error); return; }
      onNameUpdated(draftName.trim());
      setEditingName(false);
      toast.success("Групп нэр шинэчлэгдлээ.");
    });
  }

  function handleAddMember(userId: string) {
    startTransition(async () => {
      const res = await addGroupMember(conversationId, userId);
      if (!res.ok) { toast.error(res.error); return; }
      // Refresh members
      const fresh = await getGroupMembers(conversationId);
      if (fresh.ok) setMembers(fresh.data);
      setMemberSearch("");
      toast.success("Гишүүн нэмэгдлээ.");
    });
  }

  function handleRemoveMember(targetUserId: string, name: string) {
    startTransition(async () => {
      const res = await removeGroupMember(conversationId, targetUserId);
      if (!res.ok) { toast.error(res.error); return; }
      setMembers((prev) => prev.filter((m) => m.userId !== targetUserId));
      toast.success(`${name} группаас хасагдлаа.`);
    });
  }

  function handleLeave() {
    startTransition(async () => {
      const res = await leaveGroup(conversationId);
      if (!res.ok) { toast.error(res.error); return; }
      onLeft();
      onClose();
      toast.success("Та группаас гарлаа.");
    });
  }

  function handleDelete() {
    startTransition(async () => {
      const res = await deleteGroup(conversationId);
      if (!res.ok) { toast.error(res.error); return; }
      onDeleted();
      onClose();
      toast.success("Групп устгагдлаа.");
    });
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-card rounded-xl border border-border shadow-xl w-full max-w-sm overflow-hidden flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground">Групп мэдээлэл</h3>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Group name */}
        <div className="px-4 py-3 border-b border-border shrink-0">
          {editingName && isAdmin ? (
            <div className="flex items-center gap-2">
              <input
                autoFocus
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={100}
                className="flex-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-primary/30"
              />
              <button
                onClick={handleSaveName}
                disabled={isPending || !draftName.trim()}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => { setEditingName(false); setDraftName(groupName); }} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground">{groupName}</span>
              {isAdmin && (
                <button onClick={() => setEditingName(true)} className="text-muted-foreground hover:text-foreground p-1 rounded-md hover:bg-muted transition-colors">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          <p className="text-[11px] text-muted-foreground mt-0.5">{members.length} гишүүн</p>
        </div>

        {/* Members list */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-6">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
          ) : (
            <>
              {members.map((m) => (
                <div key={m.userId} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="h-8 w-8 shrink-0 rounded-full bg-primary/15 flex items-center justify-center text-sm font-semibold text-primary">
                    {m.lastName.charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground truncate">{m.lastName} {m.firstName}</p>
                    {m.role === "admin" && (
                      <p className="text-[10px] text-primary">Админ</p>
                    )}
                  </div>
                  {isAdmin && m.userId !== currentUserId && (
                    <button
                      onClick={() => handleRemoveMember(m.userId, `${m.lastName} ${m.firstName}`)}
                      disabled={isPending}
                      className="text-muted-foreground hover:text-destructive p-1 rounded-md hover:bg-muted transition-colors"
                      title="Хасах"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}

              {/* Add member section (admin only) */}
              {isAdmin && (
                <div className="px-4 py-2 border-t border-border">
                  {addingMember ? (
                    <>
                      <input
                        autoFocus
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        placeholder="Хэрэглэгч хайх..."
                        className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-primary/30 mb-1"
                      />
                      <div className="max-h-32 overflow-y-auto">
                        {nonMembers.length === 0 ? (
                          <p className="text-xs text-muted-foreground py-1">Нэмэх хэрэглэгч байхгүй.</p>
                        ) : (
                          nonMembers.map((u) => (
                            <button
                              key={u.id}
                              onClick={() => handleAddMember(u.id)}
                              disabled={isPending}
                              className="w-full flex items-center gap-2 py-1.5 text-left hover:bg-muted rounded-md px-1 transition-colors"
                            >
                              <div className="h-6 w-6 shrink-0 rounded-full bg-primary/15 flex items-center justify-center text-xs font-semibold text-primary">
                                {u.lastName.charAt(0)}
                              </div>
                              <span className="text-xs text-foreground">{u.lastName} {u.firstName}</span>
                            </button>
                          ))
                        )}
                      </div>
                      <button onClick={() => { setAddingMember(false); setMemberSearch(""); }} className="mt-1 text-xs text-muted-foreground hover:text-foreground">Болих</button>
                    </>
                  ) : (
                    <button
                      onClick={() => setAddingMember(true)}
                      className="flex items-center gap-2 text-xs text-primary hover:underline py-1"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Гишүүн нэмэх
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-4 py-3 border-t border-border flex flex-col gap-2 shrink-0">
          <button
            onClick={handleLeave}
            disabled={isPending}
            className="flex items-center justify-center gap-2 w-full rounded-lg border border-border py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-40"
          >
            <LogOut className="h-4 w-4" />
            Группаас гарах
          </button>
          {isAdmin && (
            <button
              onClick={handleDelete}
              disabled={isPending}
              className="flex items-center justify-center gap-2 w-full rounded-lg border border-destructive/40 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" />
              Групп устгах
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
