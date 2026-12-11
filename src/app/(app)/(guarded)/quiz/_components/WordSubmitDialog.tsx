"use client";

// RM-10: a participant proposes 3–5 words for a word search that is still collecting words.
// Words the admin already decided cannot be removed (the server refuses it too).

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, PenLine } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { getMyCollection, submitCollectedWords, type MyCollection } from "@/server/actions/wordsearch-collect";
import {
  validateCollectedWords, COLLECT_MIN_PER_USER, COLLECT_MAX_PER_USER, COLLECT_MIN_LETTERS, COLLECT_MAX_LETTERS,
} from "@/lib/wordsearch/collect";
import { formatDateTime } from "@/lib/utils/format";

const DECISION_LABEL = { approved: "Зөвшөөрсөн", rejected: "Татгалзсан" } as const;

export function WordSubmitDialog({ puzzleId, submittedCount }: { puzzleId: string; submittedCount: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<MyCollection | null>(null);
  const [inputs, setInputs] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [errorIndex, setErrorIndex] = useState<number | null>(null);
  const [loading, startLoad] = useTransition();
  const [saving, startSave] = useTransition();

  function openDialog() {
    setOpen(true);
    setError("");
    setErrorIndex(null);
    startLoad(async () => {
      const res = await getMyCollection(puzzleId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setData(res.data);
      const words = res.data.words.map((w) => w.word);
      setInputs([...words, ...Array(Math.max(0, COLLECT_MAX_PER_USER - words.length)).fill("")]);
    });
  }

  const statusOf = (value: string) => {
    const w = data?.words.find((x) => x.word === value.trim());
    return w && w.status !== "pending" ? w.status : null;
  };

  function save() {
    if (!data) return;
    const check = validateCollectedWords(inputs, data.language);
    if (!check.ok) {
      setError(check.error);
      // index counts non-blank entries; map it back to the input row
      const nonBlank = inputs.map((v, i) => (v.trim() ? i : -1)).filter((i) => i >= 0);
      setErrorIndex(check.index !== undefined ? nonBlank[check.index] ?? null : null);
      return;
    }
    setError("");
    setErrorIndex(null);
    startSave(async () => {
      const res = await submitCollectedWords(puzzleId, inputs);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(`${res.data.count} үг илгээгдлээ.`);
      setOpen(false);
      router.refresh();
    });
  }

  const readOnly = !data?.open;

  return (
    <>
      <Button onClick={openDialog} variant={submittedCount > 0 ? "outline" : "default"}>
        <PenLine className="h-4 w-4" aria-hidden />
        {submittedCount > 0 ? "Үгээ засах" : "Үг илгээх"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{data?.title ?? "Үг илгээх"}</DialogTitle>
            <DialogDescription>
              {COLLECT_MIN_PER_USER}–{COLLECT_MAX_PER_USER} үг оруулна уу ({data?.language === "en" ? "латин" : "кирилл"} үсэг,{" "}
              {COLLECT_MIN_LETTERS}–{COLLECT_MAX_LETTERS} үсэгтэй). Хянагч зөвшөөрсөн үгс тоглоомын торонд орно; таны нэр
              бусдад харагдахгүй.
            </DialogDescription>
          </DialogHeader>

          {loading || !data ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              {error ? <p className="text-sm text-danger-emphasis">{error}</p> : <Loader2 className="h-5 w-5 animate-spin" aria-label="Ачаалж байна" />}
            </div>
          ) : (
            <div className="space-y-2">
              {data.collectionClosesAt && (
                <p className="text-xs text-muted-foreground">Илгээх хугацаа: {formatDateTime(data.collectionClosesAt)} хүртэл</p>
              )}
              {readOnly && (
                <p className="text-sm text-warning-emphasis">Үг илгээх хугацаа дууссан.</p>
              )}
              {inputs.map((value, i) => {
                const decided = statusOf(value);
                return (
                  <div key={i} className="flex items-center gap-2">
                    <Input
                      aria-label={`Үг ${i + 1}`}
                      aria-invalid={errorIndex === i || undefined}
                      value={value}
                      maxLength={40}
                      disabled={readOnly || decided !== null}
                      onChange={(e) => setInputs((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))}
                    />
                    {decided && (
                      <StatusBadge
                        variant={decided === "approved" ? "success" : "danger"}
                        label={DECISION_LABEL[decided]}
                      />
                    )}
                  </div>
                );
              })}
              {error && <p role="alert" className="text-sm text-danger-emphasis">{error}</p>}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Хаах</Button>
            {!readOnly && data && (
              <Button onClick={save} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Илгээх
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
