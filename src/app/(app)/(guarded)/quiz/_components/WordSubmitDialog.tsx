"use client";

// RM-10: a participant proposes words for a word search that is still collecting words — the
// puzzle's min–max (RM-10b: the first «min» inputs are marked required, the rest optional).
// Words the admin already decided cannot be removed (the server refuses it too).
// `version` changes when the admin decides one of my words (live refresh): an open dialog reloads.

import { useEffect, useRef, useState, useTransition } from "react";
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
  validateCollectedWords, collectWordsLabel, COLLECT_MIN_LETTERS, COLLECT_MAX_LETTERS,
} from "@/lib/wordsearch/collect";
import { formatDateTime } from "@/lib/utils/format";

const STATUS_LABEL = { approved: "Зөвшөөрсөн", rejected: "Татгалзсан", pending: "Хянагдаж байна" } as const;
const STATUS_VARIANT = { approved: "success", rejected: "danger", pending: "neutral" } as const;

export function WordSubmitDialog({
  puzzleId, submittedCount, version, label,
}: { puzzleId: string; submittedCount: number; version?: string; label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<MyCollection | null>(null);
  const [inputs, setInputs] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [errorIndex, setErrorIndex] = useState<number | null>(null);
  const [loading, startLoad] = useTransition();
  const [saving, startSave] = useTransition();

  function load(resetInputs: boolean) {
    startLoad(async () => {
      const res = await getMyCollection(puzzleId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setData(res.data);
      if (resetInputs) {
        const words = res.data.words.map((w) => w.word);
        setInputs([...words, ...Array(Math.max(0, res.data.maxWords - words.length)).fill("")]);
      }
    });
  }

  function openDialog() {
    setOpen(true);
    setError("");
    setErrorIndex(null);
    load(true);
  }

  // Live refresh: the admin decided one of my words — refresh the badges, keep what I typed.
  const lastVersion = useRef(version);
  useEffect(() => {
    if (version === lastVersion.current) return;
    lastVersion.current = version;
    if (open) load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the version changes
  }, [version]);

  const savedStatusOf = (value: string) => data?.words.find((x) => x.word === value.trim())?.status ?? null;

  function save() {
    if (!data) return;
    const check = validateCollectedWords(inputs, data.language, { min: data.minWords, max: data.maxWords });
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
        {label ?? (submittedCount > 0 ? "Үгээ засах" : "Үг илгээх")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{data?.title ?? "Үг илгээх"}</DialogTitle>
            <DialogDescription>
              {data ? collectWordsLabel(data.minWords, data.maxWords) : "…"} үг оруулна уу ({data?.language === "en" ? "латин" : "кирилл"} үсэг,{" "}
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
                const saved = savedStatusOf(value);
                const decided = saved === "approved" || saved === "rejected";
                const required = i < data.minWords;
                return (
                  <div key={i} className="flex items-center gap-2">
                    <span
                      className={`w-16 shrink-0 text-xs ${required ? "font-medium text-foreground" : "text-muted-foreground"}`}
                    >
                      {required ? "Заавал" : "Нэмэлт"}
                    </span>
                    <Input
                      aria-label={`Үг ${i + 1}`}
                      aria-required={required || undefined}
                      aria-invalid={errorIndex === i || undefined}
                      placeholder={required ? `${i + 1}-р үг` : `${i + 1}-р үг (заавал биш)`}
                      value={value}
                      maxLength={40}
                      disabled={readOnly || decided}
                      onChange={(e) => setInputs((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))}
                    />
                    {saved && <StatusBadge variant={STATUS_VARIANT[saved]} label={STATUS_LABEL[saved]} />}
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
