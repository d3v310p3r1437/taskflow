"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared";
import { HSE_ANSWERS, HSE_ANSWER_LABELS, type HseAnswer } from "@/db/schema/safety-inspections";
import { answerProblems, bySection } from "@/lib/safety/inspection-rules";
import { finishInspection, saveInspectionAnswers } from "@/server/actions/safety-inspections";
import { cn } from "@/lib/utils";

type Item = { id: string; section: string; question: string; answer: HseAnswer | null; note: string | null };
type SaveState = "saved" | "waiting" | "saving" | "failed";
const STATE_TEXT: Record<SaveState, string> = { saved: "Хадгалсан", waiting: "Хадгалж байна…", saving: "Хадгалж байна…", failed: "Хадгалж чадсангүй" };
const CHECKED: Record<HseAnswer, string> = {
  yes: "has-[:checked]:border-success has-[:checked]:bg-success-subtle has-[:checked]:text-success-emphasis",
  no: "has-[:checked]:border-danger has-[:checked]:bg-danger-subtle has-[:checked]:text-danger-emphasis",
  na: "has-[:checked]:border-foreground has-[:checked]:bg-muted",
};
const DELAY = 800;

/** Filling in an inspection on a phone: big answers, each change saved shortly after it is made. */
export function InspectionForm({ id, answers }: { id: string; answers: Item[] }) {
  const router = useRouter();
  const [items, setItems] = useState(answers);
  const [state, setState] = useState<SaveState>("saved");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const latest = useRef(items);
  const dirty = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const busy = useRef(false);

  /** One save at a time; whatever changes meanwhile goes with the next one. */
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (busy.current || dirty.current.size === 0) return dirty.current.size === 0;
    const sent = [...dirty.current];
    dirty.current.clear();
    busy.current = true;
    setState("saving");
    let ok = false;
    try {
      const res = await saveInspectionAnswers({ id, answers: latest.current.filter((a) => sent.includes(a.id)).map((a) => ({ id: a.id, answer: a.answer, note: a.note })) });
      ok = res.ok;
      if (!res.ok) toast.error(res.error, { id: "inspection-save" });
    } catch { /* no connection: the answers stay on the page and are sent again */ }
    busy.current = false;
    if (!ok) { sent.forEach((x) => dirty.current.add(x)); setState("failed"); return false; }
    if (dirty.current.size > 0) { timer.current = setTimeout(() => void flush(), DELAY); setState("waiting"); } else setState("saved");
    return true;
  }, [id]);

  useEffect(() => {
    const leave = () => { if (document.visibilityState === "hidden") void flush(); };
    const back = () => void flush();
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current.size > 0 || busy.current) e.preventDefault(); };
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("online", back);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("online", back);
      window.removeEventListener("beforeunload", warn);
      void flush(); // leaving by a link inside the app
    };
  }, [flush]);

  function change(itemId: string, patch: Partial<Pick<Item, "answer" | "note">>) {
    latest.current = latest.current.map((a) => (a.id === itemId ? { ...a, ...patch } : a));
    setItems(latest.current);
    setErrors(({ [itemId]: _gone, ...rest }) => { void _gone; return rest; });
    dirty.current.add(itemId);
    setState("waiting");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), DELAY);
  }

  function showProblems(bad: Record<string, string>) {
    setErrors(bad);
    const first = latest.current.find((a) => bad[a.id]);
    if (first) {
      const box = document.getElementById(`q-${first.id}`);
      box?.scrollIntoView({ block: "center" });
      box?.querySelector<HTMLElement>(first.answer === "no" ? "textarea" : "input")?.focus({ preventScroll: true });
    }
  }

  function askFinish() {
    const bad = answerProblems(latest.current);
    if (Object.keys(bad).length > 0) showProblems(bad); else setConfirm(true);
  }

  async function finish() {
    clearTimeout(timer.current);
    const res = await finishInspection({ id, answers: latest.current.map((a) => ({ id: a.id, answer: a.answer, note: a.note })) });
    if (!res.ok) { if (res.fieldErrors) showProblems(res.fieldErrors); else toast.error(res.error); return; }
    dirty.current.clear();
    setState("saved");
    toast.success("Үзлэгийг дуусгалаа.");
    router.refresh();
  }

  const missing = Object.keys(errors).length;
  const answered = items.filter((a) => a.answer).length, bad = items.filter((a) => a.answer === "no").length;
  return (
    <div className="space-y-4" data-testid="inspection-form">
      {bySection(items).map((s, i) => (
        <section key={i} aria-label={s.section || "Асуултууд"} className="space-y-3">
          {s.section && <h2 className="font-medium">{s.section}</h2>}
          {s.rows.map((a) => (
            <fieldset key={a.id} id={`q-${a.id}`} aria-describedby={errors[a.id] ? `e-${a.id}` : undefined}
              className={cn("min-w-0 rounded-xl border bg-card p-4", errors[a.id] ? "border-danger" : "border-border")}>
              <legend className="float-left mb-3 w-full break-words text-sm font-medium">{a.question}</legend>
              <div className="clear-both grid grid-cols-3 gap-2">
                {HSE_ANSWERS.map((x) => (
                  <label key={x} className={cn("flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-input px-1 text-center text-sm font-medium hover:bg-muted has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", CHECKED[x])}>
                    <input type="radio" name={a.id} value={x} checked={a.answer === x} onChange={() => change(a.id, { answer: x })} className="sr-only" />
                    {HSE_ANSWER_LABELS[x]}
                  </label>
                ))}
              </div>
              {(a.answer === "no" || a.note) && (
                <Textarea rows={2} maxLength={1000} className="mt-3" value={a.note ?? ""} onChange={(e) => change(a.id, { note: e.target.value })}
                  aria-label={`Тайлбар: ${a.question}`} placeholder={a.answer === "no" ? "Юу болохгүй байна вэ?" : "Тайлбар"} />
              )}
              {errors[a.id] && <p id={`e-${a.id}`} role="alert" className="mt-2 text-sm text-danger-emphasis">{errors[a.id]}</p>}
            </fieldset>
          ))}
        </section>
      ))}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 shadow-lg md:bottom-4">
        <div className="text-sm">
          <p className="font-medium" data-testid="inspection-progress">{answered}/{items.length}{bad > 0 && ` · зөрчил ${bad}`}</p>
          {/* in the bar, not a toast: on a phone a toast covers the button */}
          {missing > 0 && <p role="alert" className="text-danger-emphasis">{missing} асуулт дутуу байна.</p>}
          <p role="status" data-state={state} data-testid="inspection-save" className={state === "failed" ? "text-danger-emphasis" : "text-muted-foreground"}>
            {STATE_TEXT[state]}{state === "failed" && <button type="button" onClick={() => void flush()} className="ml-2 font-medium underline">Дахин оролдох</button>}
          </p>
        </div>
        <Button type="button" onClick={askFinish} disabled={state === "saving"}>{state === "saving" && <Loader2 className="size-4 animate-spin" />} Үзлэгийг дуусгах</Button>
      </div>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Үзлэгийг дуусгах уу?" confirmLabel="Дуусгах" cancelLabel="Болих" onConfirm={finish}
        description={`Дууссаны дараа хариултыг өөрчлөх боломжгүй. ${bad > 0 ? `Илэрсэн ${bad} зөрчилд дараагийн хуудсанд арга хэмжээ өгнө.` : "Зөрчил илрээгүй."}`} />
    </div>
  );
}
