"use client";

import { useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import { X, Plus, Users, Briefcase, User } from "lucide-react";
import { inputClass, StatusBadge } from "@/components/shared";
import { addMeetingTasks } from "@/server/actions/meetings";
import type { MeetingDialogData } from "@/server/actions/meetings";

// ── Types ─────────────────────────────────────────────────────

type GroupType = "position" | "unit_managers" | "direct";

type RecipientGroup =
  | { type: "position";      positionId: string; label: string }
  | { type: "unit_managers"; unitIds: string[];  label: string }
  | { type: "direct";        userIds: string[];  label: string };

interface Props {
  meetingId: string;
  data: MeetingDialogData;
  open: boolean;
  onClose: () => void;
}

// ── Group resolution (client-side) ─────────────────────────────

function resolveGroups(
  groups: RecipientGroup[],
  users: MeetingDialogData["users"]
): string[] {
  const ids = new Set<string>();
  for (const g of groups) {
    if (g.type === "position") {
      users
        .filter((u) => u.positionIds.includes(g.positionId))
        .forEach((u) => ids.add(u.id));
    } else if (g.type === "unit_managers") {
      users
        .filter((u) => g.unitIds.some((uid) => u.managedUnitIds.includes(uid)))
        .forEach((u) => ids.add(u.id));
    } else {
      g.userIds.forEach((id) => ids.add(id));
    }
  }
  return [...ids];
}

// ── Component ─────────────────────────────────────────────────

export function AddMeetingTasksDialog({ meetingId, data, open, onClose }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Task fields
  const [title, setTitle]             = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate]         = useState("");
  const [priority, setPriority]       = useState<"low"|"medium"|"high"|"urgent">("medium");

  // Recipient groups
  const [groups, setGroups]       = useState<RecipientGroup[]>([]);
  const [groupType, setGroupType] = useState<GroupType>("position");

  // Temp selection state per group type
  const [selPosition, setSelPosition]   = useState("");
  const [selUnits, setSelUnits]         = useState<string[]>([]);
  const [selUsers, setSelUsers]         = useState<string[]>([]);

  const resolvedUserIds = useMemo(
    () => resolveGroups(groups, data.users),
    [groups, data.users]
  );

  const resolvedNames = useMemo(
    () =>
      resolvedUserIds.map(
        (id) => data.users.find((u) => u.id === id)?.name ?? id
      ),
    [resolvedUserIds, data.users]
  );

  if (!open) return null;

  function handleAddGroup() {
    if (groupType === "position" && selPosition) {
      const pos = data.positions.find((p) => p.id === selPosition);
      if (!pos) return;
      setGroups((g) => [
        ...g,
        { type: "position", positionId: selPosition, label: `Албан тушаал: ${pos.name}` },
      ]);
      setSelPosition("");
    } else if (groupType === "unit_managers" && selUnits.length > 0) {
      const names = selUnits
        .map((id) => data.orgUnits.find((u) => u.id === id)?.name ?? id)
        .join(", ");
      setGroups((g) => [
        ...g,
        { type: "unit_managers", unitIds: selUnits, label: `Нэгжийн дарга нар: ${names}` },
      ]);
      setSelUnits([]);
    } else if (groupType === "direct" && selUsers.length > 0) {
      const names = selUsers
        .map((id) => data.users.find((u) => u.id === id)?.name ?? id)
        .join(", ");
      setGroups((g) => [
        ...g,
        { type: "direct", userIds: selUsers, label: `Шууд: ${names}` },
      ]);
      setSelUsers([]);
    }
  }

  function handleRemoveGroup(i: number) {
    setGroups((g) => g.filter((_, idx) => idx !== i));
  }

  function toggleUnit(id: string) {
    setSelUnits((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleUser(id: string) {
    setSelUsers((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function handleSubmit() {
    setServerError(null);
    setSuccessMsg(null);

    if (!title.trim()) {
      setServerError("Үүргийн гарчиг оруулна уу.");
      return;
    }
    if (resolvedUserIds.length === 0) {
      setServerError("Хамгийн багадаа 1 хүн сонгоно уу.");
      return;
    }

    startTransition(async () => {
      const result = await addMeetingTasks({
        meetingId,
        userIds:     resolvedUserIds,
        title:       title.trim(),
        description: description.trim() || null,
        dueDate:     dueDate || null,
        priority,
      });

      if (!result.ok) {
        setServerError(result.error);
        return;
      }

      const { created, skipped } = result.data;
      setSuccessMsg(
        `${created} үүрэг амжилттай нэмэгдлээ.` +
        (skipped > 0 ? ` (${skipped} хэрэглэгч зөвшөөрөгдөөгүй тул орхигдлоо)` : "")
      );

      // Reset form
      setTitle("");
      setDescription("");
      setDueDate("");
      setPriority("medium");
      setGroups([]);
      router.refresh();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold text-foreground">Хуралд үүрэг нэмэх</h2>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Хаах"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Task details */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Үүргийн мэдээлэл
            </h3>

            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                Гарчиг <span className="text-destructive">*</span>
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Үүргийн гарчиг..."
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">Тайлбар</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Дэлгэрэнгүй тайлбар..."
                rows={2}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">Эцсийн хугацаа</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">Эрэмбэ</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as typeof priority)}
                  className={inputClass}
                >
                  <option value="low">Бага</option>
                  <option value="medium">Дунд</option>
                  <option value="high">Өндөр</option>
                  <option value="urgent">Яаралтай</option>
                </select>
              </div>
            </div>
          </section>

          {/* Recipients */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Хүлээн авагчид
            </h3>

            {/* Group type tabs */}
            <div className="flex gap-1 rounded-lg border border-border bg-muted/30 p-1 text-xs">
              {(
                [
                  { key: "position",      label: "Албан тушаалаар", icon: <Briefcase className="h-3.5 w-3.5" /> },
                  { key: "unit_managers", label: "Нэгжийн дарга нар", icon: <Users className="h-3.5 w-3.5" /> },
                  { key: "direct",        label: "Шууд хүн", icon: <User className="h-3.5 w-3.5" /> },
                ] as { key: GroupType; label: string; icon: React.ReactNode }[]
              ).map(({ key, label, icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setGroupType(key)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors ${
                    groupType === key
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {icon}
                  {label}
                </button>
              ))}
            </div>

            {/* Position picker */}
            {groupType === "position" && (
              <div className="flex gap-2">
                <select
                  value={selPosition}
                  onChange={(e) => setSelPosition(e.target.value)}
                  className={`flex-1 ${inputClass}`}
                >
                  <option value="">— Албан тушаал сонгох —</option>
                  {data.positions.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddGroup}
                  disabled={!selPosition}
                  className="flex items-center gap-1 rounded-md border border-border px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 transition-colors"
                >
                  <Plus className="h-4 w-4" /> Нэмэх
                </button>
              </div>
            )}

            {/* Unit managers picker */}
            {groupType === "unit_managers" && (
              <div className="space-y-2">
                <div className="max-h-40 overflow-y-auto rounded-md border border-border divide-y divide-border">
                  {data.orgUnits.length === 0 ? (
                    <p className="py-3 text-center text-xs text-muted-foreground">Нэгж олдсонгүй</p>
                  ) : (
                    data.orgUnits.map((u) => (
                      <label key={u.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted/40">
                        <input
                          type="checkbox"
                          checked={selUnits.includes(u.id)}
                          onChange={() => toggleUnit(u.id)}
                          className="accent-primary"
                        />
                        {u.name}
                      </label>
                    ))
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleAddGroup}
                  disabled={selUnits.length === 0}
                  className="flex items-center gap-1 rounded-md border border-border px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 transition-colors"
                >
                  <Plus className="h-4 w-4" /> {selUnits.length} нэгж нэмэх
                </button>
              </div>
            )}

            {/* Direct user picker */}
            {groupType === "direct" && (
              <div className="space-y-2">
                <div className="max-h-40 overflow-y-auto rounded-md border border-border divide-y divide-border">
                  {data.users.length === 0 ? (
                    <p className="py-3 text-center text-xs text-muted-foreground">Хэрэглэгч олдсонгүй</p>
                  ) : (
                    data.users.map((u) => (
                      <label key={u.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted/40">
                        <input
                          type="checkbox"
                          checked={selUsers.includes(u.id)}
                          onChange={() => toggleUser(u.id)}
                          className="accent-primary"
                        />
                        {u.name}
                      </label>
                    ))
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleAddGroup}
                  disabled={selUsers.length === 0}
                  className="flex items-center gap-1 rounded-md border border-border px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 transition-colors"
                >
                  <Plus className="h-4 w-4" /> {selUsers.length} хүн нэмэх
                </button>
              </div>
            )}

            {/* Added groups */}
            {groups.length > 0 && (
              <div className="space-y-1.5">
                {groups.map((g, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-2 text-sm"
                  >
                    <span className="text-foreground">{g.label}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveGroup(i)}
                      className="text-muted-foreground hover:text-destructive transition-colors"
                      aria-label="Бүлэг хасах"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Resolved users preview */}
            {resolvedUserIds.length > 0 && (
              <div className="rounded-md border border-border bg-muted/20 px-3 py-2.5">
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                  Нийт <span className="text-foreground font-semibold">{resolvedUserIds.length}</span> өвөрмөц хүн:
                </p>
                <div className="flex flex-wrap gap-1">
                  {resolvedNames.map((name, i) => (
                    <StatusBadge key={i} variant="neutral" label={name} />
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Messages */}
          {serverError && (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {serverError}
            </p>
          )}
          {successMsg && (
            <p className="rounded-md border border-[hsl(142_76%_80%)] bg-[hsl(142_76%_96%)] px-3 py-2 text-sm text-[hsl(142_72%_29%)] dark:bg-[hsl(142_40%_12%)] dark:text-[hsl(142_60%_60%)]">
              {successMsg}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-border px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border px-4 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            Хаах
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isPending || resolvedUserIds.length === 0 || !title.trim()}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isPending
              ? "Нэмж байна..."
              : resolvedUserIds.length > 0
              ? `${resolvedUserIds.length} task үүсгэх`
              : "Task үүсгэх"}
          </button>
        </div>
      </div>
    </div>
  );
}
