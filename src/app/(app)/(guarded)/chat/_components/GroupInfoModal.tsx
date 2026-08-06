"use client";

import { useState, useTransition, useEffect, useCallback } from "react";
import {
  X, Pencil, UserPlus, UserMinus, LogOut, Trash2, Check, Users,
  ShieldPlus, ShieldMinus, Crown,
} from "lucide-react";
import { toast } from "sonner";
import {
  getGroupMembers,
  addGroupMember,
  removeGroupMember,
  setMemberRole,
  updateGroupName,
  leaveGroup,
  leaveGroupWithSuccessor,
  deleteGroup,
  type GroupMember,
} from "@/server/actions/chat-group";
import type { OrgUserForChat } from "@/server/actions/chat";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useChatContext } from "@/components/chat/ChatProvider";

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
  const { subscribeSSE } = useChatContext();
  const [members,       setMembers]       = useState<GroupMember[]>([]);
  const [loading,       setLoading]       = useState(false);
  const [editingName,   setEditingName]   = useState(false);
  const [draftName,     setDraftName]     = useState(groupName);
  const [addingMember,  setAddingMember]  = useState(false);
  const [memberSearch,  setMemberSearch]  = useState("");
  const [isPending,     startTransition]  = useTransition();

  // Leave / delete flow state
  const [confirmLeaveOpen,   setConfirmLeaveOpen]   = useState(false);
  const [confirmDeleteLast,  setConfirmDeleteLast]  = useState(false);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);
  const [successorOpen,      setSuccessorOpen]      = useState(false);
  const [successorId,        setSuccessorId]        = useState<string | null>(null);

  useEffect(() => { setDraftName(groupName); }, [groupName]);

  const refreshMembers = useCallback(() => {
    getGroupMembers(conversationId).then((res) => {
      if (res.ok) setMembers(res.data);
    });
  }, [conversationId]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    getGroupMembers(conversationId).then((res) => {
      setLoading(false);
      if (res.ok) setMembers(res.data);
    });
  }, [open, conversationId]);

  // Real-time member list refresh while the modal is open
  useEffect(() => {
    if (!open) return;
    return subscribeSSE((payload) => {
      if (
        (payload.type === "member_added" ||
          payload.type === "member_removed" ||
          payload.type === "member_role_changed") &&
        payload.conversationId === conversationId
      ) {
        refreshMembers();
      }
    });
  }, [open, conversationId, subscribeSSE, refreshMembers]);

  const myRole    = members.find((m) => m.userId === currentUserId)?.role ?? "member";
  const isAdmin   = myRole === "admin";
  const adminCount = members.filter((m) => m.role === "admin").length;
  const others    = members.filter((m) => m.userId !== currentUserId);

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
      refreshMembers();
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

  function handleSetRole(targetUserId: string, role: "admin" | "member", name: string) {
    startTransition(async () => {
      const res = await setMemberRole(conversationId, targetUserId, role);
      if (!res.ok) { toast.error(res.error); return; }
      setMembers((prev) => prev.map((m) => m.userId === targetUserId ? { ...m, role } : m));
      toast.success(role === "admin" ? `${name} админ боллоо.` : `${name} админаас хасагдлаа.`);
    });
  }

  // Decide which leave path applies
  function handleLeaveClick() {
    if (others.length === 0) {
      setConfirmDeleteLast(true);
    } else if (isAdmin && adminCount === 1) {
      setSuccessorId(others[0]?.userId ?? null);
      setSuccessorOpen(true);
    } else {
      setConfirmLeaveOpen(true);
    }
  }

  async function doLeave() {
    const res = await leaveGroup(conversationId);
    if (!res.ok) { toast.error(res.error); return; }
    if (res.data.deleted) onDeleted(); else onLeft();
    onClose();
    toast.success(res.data.deleted ? "Групп устгагдлаа." : "Та группаас гарлаа.");
  }

  async function doLeaveWithSuccessor() {
    if (!successorId) { toast.error("Шинэ админ сонгоно уу."); return; }
    const res = await leaveGroupWithSuccessor(conversationId, successorId);
    if (!res.ok) { toast.error(res.error); return; }
    setSuccessorOpen(false);
    onLeft();
    onClose();
    toast.success("Та эрхээ шилжүүлж группаас гарлаа.");
  }

  async function doDelete() {
    const res = await deleteGroup(conversationId);
    if (!res.ok) { toast.error(res.error); return; }
    onDeleted();
    onClose();
    toast.success("Групп устгагдлаа.");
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
              {/* Add member section (admin only) — top of the list */}
              {isAdmin && (
                <div className="px-4 py-2 border-b border-border">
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

              {members.map((m) => {
                const name    = `${m.lastName} ${m.firstName}`;
                const isSelf  = m.userId === currentUserId;
                const isLastAdmin = m.role === "admin" && adminCount <= 1;
                return (
                  <div key={m.userId} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="h-8 w-8 shrink-0 rounded-full overflow-hidden bg-primary/15 flex items-center justify-center text-sm font-semibold text-primary">
                      {m.avatarUrl
                        ? <img src={m.avatarUrl} alt="" className="h-full w-full object-cover" />
                        : m.lastName.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-foreground truncate">
                        {name}{isSelf && <span className="text-muted-foreground"> (та)</span>}
                      </p>
                      {m.role === "admin" && (
                        <p className="inline-flex items-center gap-1 text-[10px] text-primary">
                          <Crown className="h-2.5 w-2.5" /> Админ
                        </p>
                      )}
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        {m.role === "member" ? (
                          <button
                            onClick={() => handleSetRole(m.userId, "admin", name)}
                            disabled={isPending}
                            className="text-muted-foreground hover:text-primary p-1 rounded-md hover:bg-muted transition-colors disabled:opacity-40"
                            title="Админ болгох"
                          >
                            <ShieldPlus className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleSetRole(m.userId, "member", name)}
                            disabled={isPending || isLastAdmin}
                            className="text-muted-foreground hover:text-amber-600 p-1 rounded-md hover:bg-muted transition-colors disabled:opacity-30"
                            title={isLastAdmin ? "Сүүлийн админыг хасах боломжгүй" : "Админаас хасах"}
                          >
                            <ShieldMinus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {!isSelf && (
                          <button
                            onClick={() => handleRemoveMember(m.userId, name)}
                            disabled={isPending}
                            className="text-muted-foreground hover:text-destructive p-1 rounded-md hover:bg-muted transition-colors disabled:opacity-40"
                            title="Хасах"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-4 py-3 border-t border-border flex flex-col gap-2 shrink-0">
          <button
            onClick={handleLeaveClick}
            disabled={isPending}
            className="flex items-center justify-center gap-2 w-full rounded-lg border border-border py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-40"
          >
            <LogOut className="h-4 w-4" />
            Группаас гарах
          </button>
          {isAdmin && (
            <button
              onClick={() => setConfirmDeleteGroup(true)}
              disabled={isPending}
              className="flex items-center justify-center gap-2 w-full rounded-lg border border-destructive/40 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" />
              Групп устгах
            </button>
          )}
        </div>
      </div>

      {/* Successor picker (sole admin leaving) */}
      {successorOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50"
          onClick={(e) => { if (e.target === e.currentTarget) setSuccessorOpen(false); }}
        >
          <div className="bg-card rounded-2xl border border-border shadow-xl w-full max-w-sm p-5">
            <h3 className="text-base font-semibold text-foreground">Шинэ админ сонгох</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Та цорын ганц админ байна. Гарахын өмнө өөр гишүүнийг админ болгоно уу.
            </p>
            <div className="mt-4 max-h-56 overflow-y-auto rounded-lg border border-border">
              {others.map((m) => {
                const selected = successorId === m.userId;
                return (
                  <button
                    key={m.userId}
                    onClick={() => setSuccessorId(m.userId)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${selected ? "bg-primary/10" : "hover:bg-muted/60"}`}
                  >
                    <div className={`h-7 w-7 shrink-0 rounded-full flex items-center justify-center text-xs font-semibold ${selected ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary"}`}>
                      {selected ? <Check className="h-3.5 w-3.5" /> : m.lastName.charAt(0)}
                    </div>
                    <span className="text-sm text-foreground">{m.lastName} {m.firstName}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <button
                onClick={() => setSuccessorOpen(false)}
                className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Цуцлах
              </button>
              <button
                onClick={doLeaveWithSuccessor}
                disabled={!successorId}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                Шилжүүлж гарах
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Simple leave confirm */}
      <ConfirmDialog
        open={confirmLeaveOpen}
        onOpenChange={setConfirmLeaveOpen}
        title="Та энэ чатаас гарах уу?"
        description="Гарсны дараа энэ чат таны жагсаалтаас алга болно."
        confirmLabel="Гарах"
        variant="destructive"
        onConfirm={doLeave}
      />

      {/* Last member → delete confirm */}
      <ConfirmDialog
        open={confirmDeleteLast}
        onOpenChange={setConfirmDeleteLast}
        title="Сүүлийн гишүүн тул чатыг устгах уу?"
        description="Та энэ группын сүүлчийн гишүүн байна. Гарвал групп бүрмөсөн устгагдана."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={doLeave}
      />

      {/* Delete group confirm (admin) */}
      <ConfirmDialog
        open={confirmDeleteGroup}
        onOpenChange={setConfirmDeleteGroup}
        title="Группыг устгах уу?"
        description="Групп бүх гишүүдээс устгагдана. Энэ үйлдлийг буцаах боломжгүй."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={doDelete}
      />
    </div>
  );
}
