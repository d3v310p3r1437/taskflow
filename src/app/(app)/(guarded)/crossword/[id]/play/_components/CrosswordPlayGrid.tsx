"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, ArrowDown, CheckCircle2, AlertCircle, Check } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { autosaveCrosswordAnswers, submitCrosswordAnswers } from "@/server/actions/crossword-play";
import type { PlayGrid, PlayPlacement } from "@/server/actions/crossword-play";

interface Props {
  grid: PlayGrid;
}

const CYRILLIC_KEY_RE = /^[А-ЯЁӨҮа-яёөү]$/;

type Direction = "across" | "down";

interface CellInfo {
  number: number | null;
  acrossId: string | null;
  downId: string | null;
}

function delta(direction: Direction): [number, number] {
  return direction === "down" ? [1, 0] : [0, 1];
}

function draftKey(attemptId: string): string {
  return `crossword_draft_${attemptId}`;
}

const AUTOSAVE_DEBOUNCE_MS = 7000;
const AUTOSAVE_MAX_WAIT_MS = 15000; // тасралтгүй бичиж байсан ч 15 сек тутам заавал 1 удаа autosave хийнэ
const AUTOSAVE_RETRY_THROTTLE_MS = 3000; // maxWait идэвхжсэний дараа сервер тасралтгүй унавал ч дор хаяж энэ хугацаагаар зайлуулна

export function CrosswordPlayGrid({ grid }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [activeDirection, setActiveDirection] = useState<Direction>("across");
  const [previewCell, setPreviewCell] = useState<{ across: PlayPlacement | null; down: PlayPlacement | null } | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Draft сэргээх — mount дээр л (attemptId солигдвол дахин), зөвхөн клиент тал
  // (localStorage SSR-д байхгүй тул useEffect дотор). Private browsing / quota
  // алдаа зэрэгт амиар унахгүй (try/catch, чимээгүй degrade).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey(grid.attemptId));
      if (raw) setValues(JSON.parse(raw));
    } catch {
      // localStorage ашиглах боломжгүй — draft-гүйгээр үргэлжилнэ
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid.attemptId]);

  // Draft хадгалах — 500ms debounce (values өөрчлөгдөх бүрд дахин бичихгүй)
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(draftKey(grid.attemptId), JSON.stringify(values));
      } catch {
        // квот/private browsing — чимээгүй алгасна
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [values, grid.attemptId]);

  const cellMap = useMemo(() => {
    const cellMap = new Map<string, CellInfo>();

    for (const p of grid.placements) {
      const [dr, dc] = delta(p.direction as Direction);
      for (let i = 0; i < p.length; i++) {
        const key = `${p.row + dr * i},${p.col + dc * i}`;
        const existing = cellMap.get(key) ?? { number: null, acrossId: null, downId: null };
        if (p.direction === "across") existing.acrossId = p.placementId;
        else existing.downId = p.placementId;
        if (i === 0 && p.clueNumber !== null) existing.number = p.clueNumber;
        cellMap.set(key, existing);
      }
    }
    return cellMap;
  }, [grid.placements]);

  const acrossClues = useMemo(
    () => grid.placements.filter((p) => p.direction === "across").sort((a, b) => (a.clueNumber ?? 0) - (b.clueNumber ?? 0)),
    [grid.placements],
  );
  const downClues = useMemo(
    () => grid.placements.filter((p) => p.direction === "down").sort((a, b) => (a.clueNumber ?? 0) - (b.clueNumber ?? 0)),
    [grid.placements],
  );
  const placementById = useMemo(
    () => new Map(grid.placements.map((p) => [p.placementId, p])),
    [grid.placements],
  );

  const filledCount = Object.values(values).filter((v) => v.length > 0).length;
  const totalCells = cellMap.size;

  // Placement-ийн БҮХ нүд дүүрсэн эсэхийг л шалгана (зөв эсэхийг ШАЛГАХГҮЙ) — clue
  // жагсаалтад бөглөсөн/бөглөөгүй ялгах зорилготой. Render бүрт шууд тооцоолно
  // (30×30 тор дээр ч хурдан) — placement тоо маш их болвол useMemo нэмж болно.
  function isPlacementFilled(p: PlayPlacement): boolean {
    const [dr, dc] = delta(p.direction as Direction);
    for (let i = 0; i < p.length; i++) {
      if (!values[`${p.row + dr * i},${p.col + dc * i}`]) return false;
    }
    return true;
  }

  // Grid том бол (>12×12) ямар ч контейнерийн өргөнд хажуу-хажуу багтахгүй тул
  // хэзээ ч биш, шууд доод тал руу (stacked).
  const isLargeGrid = Math.max(grid.gridRows, grid.gridCols) > 12;

  function focusCell(row: number, col: number) {
    const el = inputRefs.current[`${row},${col}`];
    el?.focus();
    el?.select();
  }

  function focusPlacement(p: PlayPlacement) {
    setActiveDirection(p.direction as Direction);
    focusCell(p.row, p.col);
  }

  function handleChange(row: number, col: number, raw: string) {
    const letter = raw.slice(-1).toUpperCase();
    const key = `${row},${col}`;
    if (letter && !CYRILLIC_KEY_RE.test(letter)) return;

    setValues((v) => ({ ...v, [key]: letter }));

    if (letter) {
      const cell = cellMap.get(key);
      const dirId = activeDirection === "across" ? cell?.acrossId : cell?.downId;
      if (dirId) {
        const [dr, dc] = delta(activeDirection);
        const nextKey = `${row + dr},${col + dc}`;
        const nextCell = cellMap.get(nextKey);
        const nextDirId = activeDirection === "across" ? nextCell?.acrossId : nextCell?.downId;
        if (nextDirId === dirId) focusCell(row + dr, col + dc);
      }
    }
  }

  function handleKeyDown(row: number, col: number, e: React.KeyboardEvent<HTMLInputElement>) {
    const key = `${row},${col}`;
    if (e.key === "Backspace" && !values[key]) {
      const cell = cellMap.get(key);
      const dirId = activeDirection === "across" ? cell?.acrossId : cell?.downId;
      if (dirId) {
        const [dr, dc] = delta(activeDirection);
        const prevKey = `${row - dr},${col - dc}`;
        const prevCell = cellMap.get(prevKey);
        const prevDirId = activeDirection === "across" ? prevCell?.acrossId : prevCell?.downId;
        if (prevDirId === dirId) {
          e.preventDefault();
          setValues((v) => ({ ...v, [prevKey]: "" }));
          focusCell(row - dr, col - dc);
        }
      }
    }
  }

  function handleCellClick(row: number, col: number) {
    const cell = cellMap.get(`${row},${col}`);
    if (!cell) return;
    if (activeDirection === "across" && cell.acrossId) return;
    if (activeDirection === "down" && cell.downId) return;
    // Идэвхтэй чиглэл тухайн нүдэнд байхгүй бол боломжтой чиглэл рүү шилжинэ
    if (cell.acrossId) setActiveDirection("across");
    else if (cell.downId) setActiveDirection("down");
  }

  function buildAnswers(fromValues: Record<string, string> = values) {
    return grid.placements.map((p) => {
      const [dr, dc] = delta(p.direction as Direction);
      let value = "";
      for (let i = 0; i < p.length; i++) {
        value += fromValues[`${p.row + dr * i},${p.col + dc * i}`] ?? "";
      }
      return { placementId: p.placementId, value };
    });
  }

  // values-ийг үргэлж хамгийн сүүлийн утгаар барина — event listener-үүд (flush)
  // ганц удаа mount дээр бүртгэгдэх тул closure-ийн хуучирсан values-ээс сэргийлнэ.
  const valuesRef = useRef(values);
  useEffect(() => { valuesRef.current = values; }, [values]);
  const lastSavedAtRef = useRef(Date.now());
  // Сервер тасралтгүй унавал ч (res.ok хэзээ ч true болохгүй бол lastSavedAtRef
  // хэзээ ч ахихгүй) delay=0 болж товшилт/өөрчлөлт бүрд шинэ хүсэлт бөмбөгдөхөөс
  // сэргийлнэ — хамгийн сүүлд ХҮСЭЛТ ЯВУУЛСАН (амжилттай эсэхээс үл хамааран) цагийг
  // тусад нь барьж, доод хязгаартай (throttle) болгоно.
  const lastAttemptAtRef = useRef(0);

  function fireAutosave(fromValues: Record<string, string>) {
    lastAttemptAtRef.current = Date.now();
    // lastSavedAtRef-ийг ЗӨВХӨН амжилттай хариу ирсний дараа шинэчилнэ — хүсэлт
    // унавал дараагийн maxWait-аар албадан хадгалалт дахин 15 сек хүлээх ёсгүй.
    autosaveCrosswordAnswers(grid.attemptId, buildAnswers(fromValues))
      .then((res) => {
        if (res.ok) lastSavedAtRef.current = Date.now();
        else console.error("autosave алдаа:", res.error);
      })
      .catch((err) => console.error("autosave алдаа:", err));
  }

  // Autosave — 7 секундын debounce (values тогтворжсоны дараа), чимээгүй (toast
  // харуулахгүй, зөвхөн console.error). Submit явж байх үед (isPending) алгасна —
  // race-ээс сэргийлнэ. localStorage draft хэвээр (offline/reload-ийн эсрэг найдвартай
  // fallback). maxWait: тасралтгүй бичсэн ч сүүлийн АМЖИЛТТАЙ autosave-аас 15 сек
  // өнгөрвөл debounce-ийг хүлээхгүй шууд дуудна (7 сек-ээс богино завсартай бичих
  // хэрэглэгч ч хэзээ ч удаан хугацаагаар автосэйвгүй үлдэхгүй) — гэхдээ 3 секундын
  // доод хязгаартай (throttle), ингэснээр сервер тасралтгүй унаж байвал ч товшилт/
  // өөрчлөлт бүрд шинэ хүсэлт бөмбөгдөхгүй.
  useEffect(() => {
    if (isPending) return;
    const elapsedSinceLastSave = Date.now() - lastSavedAtRef.current;
    const delay = elapsedSinceLastSave >= AUTOSAVE_MAX_WAIT_MS
      ? Math.max(0, AUTOSAVE_RETRY_THROTTLE_MS - (Date.now() - lastAttemptAtRef.current))
      : AUTOSAVE_DEBOUNCE_MS;
    const timer = setTimeout(() => fireAutosave(values), delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, grid.attemptId, isPending]);

  // Хуудас нуугдах (tab солих) / хаагдах үед сүүлийн autosave-ийг заавал явуулна —
  // pending debounce timer-ийг хүлээхгүй шууд flush хийнэ ("best effort": хуудас
  // шууд force-close хийгдвэл хүсэлт дуусахгүй ч байж болно, гэхдээ ихэнх тохиолдолд
  // (tab солих, navigate away) хүрнэ).
  useEffect(() => {
    function flush() {
      if (isPending) return;
      fireAutosave(valuesRef.current);
    }
    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") flush();
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", flush);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid.attemptId, isPending]);

  function handleSubmit() {
    const answers = buildAnswers();

    start(async () => {
      const res = await submitCrosswordAnswers(grid.attemptId, answers);
      if (!res.ok) { toast.error(res.error); return; }
      try {
        localStorage.removeItem(draftKey(grid.attemptId));
      } catch {
        // ямар ч алдаа гарсан ч илгээлт амжилттай тул үргэлжлүүлнэ
      }
      router.push(`/crossword/attempts/${grid.attemptId}`);
    });
  }

  const cellSize = 36;

  return (
    <div className="space-y-6">
      <PageHeader
        title={grid.title}
        description="Доорх нүднүүдийг бөглөж, асуултуудад тулгуурлан хариулна уу. Илгээсний дараа засах боломжгүй, ганцхан удаа оролдлого өгнө."
      />

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {filledCount === totalCells
          ? <span className="flex items-center gap-1 text-green-600 dark:text-green-400"><CheckCircle2 className="h-4 w-4" /> Бүх нүд бөглөгдлөө</span>
          : <span className="flex items-center gap-1"><AlertCircle className="h-4 w-4 text-amber-500" />{filledCount}/{totalCells} нүд бөглөгдсөн</span>}
      </div>

      {/* Идэвхтэй асуулт — тогтмол мөр (absolute tooltip биш, overflow-x-auto grid
          контейнерт clip хийгдэхээс сэргийлнэ; DOM урсгалд байдаг тул mobile touch/
          keyboard focus хоёуланд адилхан ажиллана). `sticky top-0`: (app)/layout.tsx-ийн
          `<main className="overflow-auto">` нь scroll контейнер (page window биш) тул
          том тор доош scroll хийхэд энэ мөр дэлгэцний дээд ирмэгт наалдаж хэвээр
          харагдана — том тор доод хэсгийн нүдэнд ч асуулт "далд орохгүй". */}
      <div className="sticky top-0 z-30 min-h-[2.75rem] rounded-lg border border-border bg-card px-3 py-2 text-xs text-popover-foreground shadow-sm">
        {previewCell ? (
          <div className="space-y-1">
            {previewCell.across && (
              <p className="flex items-start gap-1.5">
                <ArrowRight className="h-3.5 w-3.5 shrink-0 mt-0.5 text-muted-foreground" />
                <span><span className="font-medium text-foreground">{previewCell.across.clueNumber}.</span> {previewCell.across.question}</span>
              </p>
            )}
            {previewCell.down && (
              <p className="flex items-start gap-1.5">
                <ArrowDown className="h-3.5 w-3.5 shrink-0 mt-0.5 text-muted-foreground" />
                <span><span className="font-medium text-foreground">{previewCell.down.clueNumber}.</span> {previewCell.down.question}</span>
              </p>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground">Дугаартай нүд дээр хулгана авчрах эсвэл сонгоход энд асуулт харагдана.</p>
        )}
      </div>

      <div className="@container">
        <div className={isLargeGrid ? "flex flex-col gap-6" : "grid gap-6 @3xl:grid-cols-[auto_1fr]"}>
          {/* Grid */}
          <div className="overflow-x-auto rounded-lg border border-border bg-muted p-3">
            <div
              className="relative"
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${grid.gridCols}, ${cellSize}px)`,
                gridTemplateRows: `repeat(${grid.gridRows}, ${cellSize}px)`,
                gap: 2,
              }}
            >
              {Array.from({ length: grid.gridRows }).flatMap((_, r) =>
                Array.from({ length: grid.gridCols }).map((_, c) => {
                  const key = `${r},${c}`;
                  const cell = cellMap.get(key);
                  if (!cell) return null;
                  const acrossClue = cell.acrossId ? placementById.get(cell.acrossId) : null;
                  const downClue = cell.downId ? placementById.get(cell.downId) : null;
                  const isNumbered = cell.number !== null;
                  return (
                    <div
                      key={key}
                      className="relative"
                      style={{ gridColumn: c + 1, gridRow: r + 1 }}
                      onMouseEnter={isNumbered ? () => setPreviewCell({ across: acrossClue ?? null, down: downClue ?? null }) : undefined}
                      onMouseLeave={isNumbered ? () => setPreviewCell(null) : undefined}
                    >
                      {isNumbered && (
                        <span className="pointer-events-none absolute left-0.5 top-0 z-10 text-[9px] font-medium text-muted-foreground">
                          {cell.number}
                        </span>
                      )}
                      <input
                        ref={(el) => { inputRefs.current[key] = el; }}
                        value={values[key] ?? ""}
                        maxLength={1}
                        disabled={isPending}
                        onChange={(e) => handleChange(r, c, e.target.value)}
                        onKeyDown={(e) => handleKeyDown(r, c, e)}
                        onFocus={() => {
                          handleCellClick(r, c);
                          if (isNumbered) setPreviewCell({ across: acrossClue ?? null, down: downClue ?? null });
                        }}
                        onBlur={isNumbered ? () => setPreviewCell(null) : undefined}
                        className="h-full w-full rounded-sm border border-border bg-background text-center text-sm font-semibold uppercase text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                      />
                    </div>
                  );
                }),
              )}
            </div>
          </div>

          {/* Clues */}
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <ArrowRight className="h-4 w-4" /> Хэвтээ
              </h2>
              <ul className="space-y-2">
                {acrossClues.map((p) => {
                  const filled = isPlacementFilled(p);
                  return (
                    <li key={p.placementId}>
                      <button
                        type="button"
                        onClick={() => focusPlacement(p)}
                        className={
                          filled
                            ? "flex items-start gap-1.5 text-left text-sm text-muted-foreground/50 line-through transition-colors hover:text-muted-foreground"
                            : "flex items-start gap-1.5 text-left text-sm text-muted-foreground transition-colors hover:text-foreground"
                        }
                      >
                        {filled && <Check className="h-3.5 w-3.5 shrink-0 mt-0.5 text-green-600/70" />}
                        <span><span className="font-medium text-foreground">{p.clueNumber}.</span> {p.question}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div>
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <ArrowDown className="h-4 w-4" /> Босоо
              </h2>
              <ul className="space-y-2">
                {downClues.map((p) => {
                  const filled = isPlacementFilled(p);
                  return (
                    <li key={p.placementId}>
                      <button
                        type="button"
                        onClick={() => focusPlacement(p)}
                        className={
                          filled
                            ? "flex items-start gap-1.5 text-left text-sm text-muted-foreground/50 line-through transition-colors hover:text-muted-foreground"
                            : "flex items-start gap-1.5 text-left text-sm text-muted-foreground transition-colors hover:text-foreground"
                        }
                      >
                        {filled && <Check className="h-3.5 w-3.5 shrink-0 mt-0.5 text-green-600/70" />}
                        <span><span className="font-medium text-foreground">{p.clueNumber}.</span> {p.question}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={isPending}
          onClick={() => setConfirmOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
        >
          {isPending ? "Илгээж байна..." : "Илгээх"}
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Илгээх үү?"
        description={
          filledCount < totalCells
            ? `${totalCells - filledCount} нүд хоосон байна. Илгээсний дараа засах боломжгүй бөгөөд дахин оролдох боломжгүй. Илгээхүү?`
            : "Илгээсний дараа засах боломжгүй бөгөөд дахин оролдох боломжгүй. Илгээхүү?"
        }
        confirmLabel="Илгээх"
        variant="default"
        onConfirm={handleSubmit}
      />
    </div>
  );
}
