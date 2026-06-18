"use client";

import { useState, useTransition, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus, X, Search } from "lucide-react";
import { delegateFulfillment, getOrgUsersForDelegation } from "@/server/actions/meetings";
import type { OrgUserOption } from "@/server/actions/meetings";

interface Props {
  targetId: string;
  currentDelegateName: string | null;
}

export function DelegateDialog({ targetId, currentDelegateName }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [orgUsers, setOrgUsers] = useState<OrgUserOption[]>([]);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && orgUsers.length === 0) {
      getOrgUsersForDelegation().then(setOrgUsers);
    }
  }, [open, orgUsers.length]);

  const filtered = useMemo(
    () =>
      orgUsers.filter((u) =>
        `${u.lastName} ${u.firstName}`.toLowerCase().includes(search.toLowerCase()),
      ),
    [orgUsers, search],
  );

  function handleClose() {
    if (!isPending) {
      setOpen(false);
      setSearch("");
      setSelectedId(null);
      setError(null);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId) return;
    setError(null);
    startTransition(async () => {
      const result = await delegateFulfillment(targetId, { specialistUserId: selectedId });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Биелэлт бичих үүрэг даатгагдлаа.");
      handleClose();
      router.refresh();
    });
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
      >
        <UserPlus className="h-3.5 w-3.5" />
        {currentDelegateName ? `Даатгасан: ${currentDelegateName}` : "Мэргэжилтэнд даатгах"}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={handleClose} />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="text-base font-semibold text-foreground">Мэргэжилтэнд даатгах</h2>
              <button onClick={handleClose} disabled={isPending} className="rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <p className="text-sm text-muted-foreground">
                Биелэлт бичих үүргийг бусад ажилтанд даатгана. Та өөрөө зөвшөөрөх (submit) үйлдлийг хийнэ.
              </p>
              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Хэрэглэгч хайх..."
                    className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto rounded-md border border-input divide-y divide-border">
                  {filtered.length === 0 ? (
                    <p className="px-3 py-2 text-sm text-muted-foreground">Олдсонгүй</p>
                  ) : (
                    filtered.map((u) => (
                      <label
                        key={u.id}
                        className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-muted/50 transition-colors"
                      >
                        <input
                          type="radio"
                          name="specialist"
                          value={u.id}
                          checked={selectedId === u.id}
                          onChange={() => setSelectedId(u.id)}
                          className="h-4 w-4 accent-primary"
                        />
                        <span className="text-foreground">{u.lastName} {u.firstName}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
              {error && <p className="text-xs text-destructive">{error}</p>}
              <div className="flex justify-end gap-3 pt-1 border-t border-border">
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
                  disabled={isPending || !selectedId}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {isPending ? "Даатгаж байна..." : "Даатгах"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
