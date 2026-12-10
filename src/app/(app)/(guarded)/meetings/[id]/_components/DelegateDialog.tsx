"use client";

import { useState, useTransition, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus, Search } from "lucide-react";
import { delegateFulfillment, getOrgUsersForDelegation } from "@/server/actions/meetings";
import type { OrgUserOption } from "@/server/actions/meetings";
import { ModalFrame } from "@/components/shared/ModalFrame";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { delegateFulfillmentSchema } from "@/lib/validators/meetings";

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
    // RM-18: same schema as the server action — inline errors without a round trip.
    const values = { specialistUserId: selectedId };
    const clientErrors = checkFields(delegateFulfillmentSchema, values);
    if (clientErrors) { showClientErrors(clientErrors, e.currentTarget); return; }

    startTransition(async () => {
      const result = await delegateFulfillment(targetId, values);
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

      <ModalFrame
        open={open}
        onClose={handleClose}
        title="Мэргэжилтэнд даатгах"
        size="md"
        busy={isPending}
      >
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-sm text-muted-foreground">
            Биелэлт бичих үүргийг бусад ажилтанд даатгана. Та өөрөө зөвшөөрөх (submit) үйлдлийг хийнэ.
          </p>
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input aria-label="Хэрэглэгч хайх"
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
          {error && <p className="text-xs text-danger-emphasis">{error}</p>}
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
      </ModalFrame>
    </>
  );
}
