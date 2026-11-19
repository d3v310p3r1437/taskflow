"use client";

import { LeaveOverlapNotice } from "@/components/shared/LeaveOverlapNotice";

import { useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, X, Search } from "lucide-react";
import { addAssignment } from "@/server/actions/meetings";
import type { OrgPositionOption, OrgUserOption } from "@/server/actions/meetings";

interface Props {
  meetingId: string;
  positions: OrgPositionOption[];
  users: OrgUserOption[];
}

type RecipientType = "position" | "user";
type Recipient = { type: RecipientType; id: string; label: string };

export function AddAssignmentDialog({ meetingId, positions, users }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  const [content, setContent] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [tab, setTab] = useState<RecipientType>("position");
  const [posSearch, setPosSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [selectedPositions, setSelectedPositions] = useState<Set<string>>(new Set());
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});

  const filteredPositions = useMemo(
    () =>
      positions.filter((p) =>
        p.name.toLowerCase().includes(posSearch.toLowerCase()),
      ),
    [positions, posSearch],
  );

  const filteredUsers = useMemo(
    () =>
      users.filter((u) => {
        const name = `${u.lastName} ${u.firstName}`.toLowerCase();
        return name.includes(userSearch.toLowerCase());
      }),
    [users, userSearch],
  );

  const selectedChips: Recipient[] = [
    ...Array.from(selectedPositions).map((id) => {
      const p = positions.find((x) => x.id === id);
      return { type: "position" as RecipientType, id, label: p?.name ?? id };
    }),
    ...Array.from(selectedUsers).map((id) => {
      const u = users.find((x) => x.id === id);
      return {
        type: "user" as RecipientType,
        id,
        label: u ? `${u.lastName} ${u.firstName}` : id,
      };
    }),
  ];

  function removeRecipient(r: Recipient) {
    if (r.type === "position") {
      setSelectedPositions((prev) => {
        const next = new Set(prev);
        next.delete(r.id);
        return next;
      });
    } else {
      setSelectedUsers((prev) => {
        const next = new Set(prev);
        next.delete(r.id);
        return next;
      });
    }
  }

  function resetForm() {
    setContent("");
    setDueDate("");
    setPosSearch("");
    setUserSearch("");
    setSelectedPositions(new Set());
    setSelectedUsers(new Set());
    setErrors({});
  }

  function handleClose() {
    if (!isPending) {
      resetForm();
      setOpen(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});

    const recipients = [
      ...Array.from(selectedPositions).map((id) => ({ type: "position" as const, id })),
      ...Array.from(selectedUsers).map((id) => ({ type: "user" as const, id })),
    ];

    startTransition(async () => {
      const result = await addAssignment({ meetingId, content, dueDate, recipients });
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      if (result.data.warning) {
        toast.warning(result.data.warning);
      } else {
        toast.success("Үүрэг амжилттай нэмэгдлээ.");
      }
      resetForm();
      setOpen(false);
      router.refresh();
    });
  }

  const inputClass =
    "w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50";

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
      >
        <Plus className="h-4 w-4" />
        Үүрэг нэмэх
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={handleClose}
          />

          {/* Dialog */}
          <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="text-base font-semibold text-foreground">Үүрэг нэмэх</h2>
              <button
                onClick={handleClose}
                disabled={isPending}
                className="rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {/* Content */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  Үүрэг агуулга <span className="text-destructive">*</span>
                </label>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Хурлаас өгсөн үүрэг даалгаврыг тайлбарлана уу..."
                  rows={4}
                  disabled={isPending}
                  className={`${inputClass} resize-none`}
                />
                {errors.content && (
                  <p className="text-xs text-destructive">{errors.content}</p>
                )}
              </div>

              {/* Due date */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  Биелүүлэх хугацаа
                  <span className="ml-1.5 text-xs text-muted-foreground">(заавал биш)</span>
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  disabled={isPending}
                  className={inputClass}
                />
              </div>

              {/* LEAVE-011 / Q-40 */}
              <LeaveOverlapNotice dueDate={dueDate} userIds={[...selectedUsers]} positionIds={[...selectedPositions]} />

              {/* Recipients */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">
                  Хариуцагч <span className="text-destructive">*</span>
                </label>

                {/* Tab switcher */}
                <div className="flex rounded-lg border border-input overflow-hidden text-sm">
                  <button
                    type="button"
                    onClick={() => setTab("position")}
                    className={`flex-1 py-2 font-medium transition-colors ${
                      tab === "position"
                        ? "bg-primary text-primary-foreground"
                        : "bg-background text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    Албан тушаалаар
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("user")}
                    className={`flex-1 py-2 font-medium transition-colors ${
                      tab === "user"
                        ? "bg-primary text-primary-foreground"
                        : "bg-background text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    Хэрэглэгчээр
                  </button>
                </div>

                {/* Search + list */}
                {tab === "position" ? (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <input
                        value={posSearch}
                        onChange={(e) => setPosSearch(e.target.value)}
                        placeholder="Албан тушаал хайх..."
                        className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-md border border-input divide-y divide-border">
                      {filteredPositions.length === 0 ? (
                        <p className="px-3 py-2 text-sm text-muted-foreground">
                          Олдсонгүй
                        </p>
                      ) : (
                        filteredPositions.map((p) => (
                          <label
                            key={p.id}
                            className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-muted/50 transition-colors"
                          >
                            <input
                              type="checkbox"
                              checked={selectedPositions.has(p.id)}
                              onChange={(e) => {
                                setSelectedPositions((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(p.id);
                                  else next.delete(p.id);
                                  return next;
                                });
                              }}
                              className="h-4 w-4 rounded border-input accent-primary"
                            />
                            <span className="text-foreground">{p.name}</span>
                          </label>
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <input
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Хэрэглэгч хайх..."
                        className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-md border border-input divide-y divide-border">
                      {filteredUsers.length === 0 ? (
                        <p className="px-3 py-2 text-sm text-muted-foreground">
                          Олдсонгүй
                        </p>
                      ) : (
                        filteredUsers.map((u) => (
                          <label
                            key={u.id}
                            className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-muted/50 transition-colors"
                          >
                            <input
                              type="checkbox"
                              checked={selectedUsers.has(u.id)}
                              onChange={(e) => {
                                setSelectedUsers((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(u.id);
                                  else next.delete(u.id);
                                  return next;
                                });
                              }}
                              className="h-4 w-4 rounded border-input accent-primary"
                            />
                            <span className="text-foreground">
                              {u.lastName} {u.firstName}
                            </span>
                          </label>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* Selected chips */}
                {selectedChips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedChips.map((r) => (
                      <span
                        key={`${r.type}-${r.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
                      >
                        {r.type === "position" ? "Тушаал: " : ""}
                        {r.label}
                        <button
                          type="button"
                          onClick={() => removeRecipient(r)}
                          className="ml-0.5 rounded-full hover:bg-primary/20 p-0.5 transition-colors"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {errors.recipients && (
                  <p className="text-xs text-destructive">{errors.recipients}</p>
                )}
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isPending}
                  className="rounded-lg border border-input px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
                >
                  Болих
                </button>
                <button
                  type="submit"
                  disabled={isPending || selectedChips.length === 0}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {isPending ? "Хадгалж байна..." : "Үүрэг нэмэх"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
