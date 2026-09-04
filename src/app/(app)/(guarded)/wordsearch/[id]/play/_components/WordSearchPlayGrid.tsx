"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Check } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { findWord, submitWordSearchAttempt } from "@/server/actions/wordsearch-play";
import type { PlayGrid } from "@/server/actions/wordsearch-play";
import { WORDSEARCH_FOUND_COLORS } from "@/lib/wordsearch/colors";
import { WordSearchLeaderboardPanel } from "./WordSearchLeaderboardPanel";
import { WordFoundToastStack, type WordFoundToastItem } from "./WordFoundToast";
import type { WordSearchLiveLeaderboardRow } from "@/lib/wordsearch/live-leaderboard";

interface Props {
  grid: PlayGrid;
  meUserId: string;
}

function cellKey(row: number, col: number): string {
  return `${row},${col}`;
}

// Эхлэх нүднээс чиглэл рүү clamp хийж, тор дотор багтах хамгийн урт шулуун замыг (8 чиглэлийн
// аль нэг рүү снап хийсэн) тооцно — drag хийж байх үеийн preview ба findWord рүү илгээх эцсийн
// сонголт хоёуланд ашиглана.
function clampToStraightLine(
  startRow: number, startCol: number, rawRow: number, rawCol: number, gridRows: number, gridCols: number,
): { endRow: number; endCol: number } {
  const dr = Math.sign(rawRow - startRow);
  const dc = Math.sign(rawCol - startCol);
  if (dr === 0 && dc === 0) return { endRow: startRow, endCol: startCol };

  let maxSteps = Infinity;
  if (dr === 1) maxSteps = Math.min(maxSteps, gridRows - 1 - startRow);
  if (dr === -1) maxSteps = Math.min(maxSteps, startRow);
  if (dc === 1) maxSteps = Math.min(maxSteps, gridCols - 1 - startCol);
  if (dc === -1) maxSteps = Math.min(maxSteps, startCol);

  const rawSteps = Math.max(Math.abs(rawRow - startRow), Math.abs(rawCol - startCol));
  const steps = Math.min(rawSteps, maxSteps);
  return { endRow: startRow + dr * steps, endCol: startCol + dc * steps };
}

function cellsAlongPath(startRow: number, startCol: number, endRow: number, endCol: number): [number, number][] {
  const dr = Math.sign(endRow - startRow);
  const dc = Math.sign(endCol - startCol);
  const steps = Math.max(Math.abs(endRow - startRow), Math.abs(endCol - startCol));
  const cells: [number, number][] = [];
  for (let i = 0; i <= steps; i++) cells.push([startRow + dr * i, startCol + dc * i]);
  return cells;
}

interface Selection { startRow: number; startCol: number; endRow: number; endCol: number }

export function WordSearchPlayGrid({ grid, meUserId }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selecting, setSelecting] = useState<Selection | null>(null);
  // Reload хийхэд явцаа сэргээхэд grid.foundWords-оор эхний state-ийг ачаална (сервер дээр
  // аль хэдийн хадгалагдсан, зөвхөн клиентийн харагдац "0 олдсон" гэж худал харуулахгүй байх).
  const [foundColorByPlacement, setFoundColorByPlacement] = useState<Record<string, number>>(() =>
    Object.fromEntries(grid.foundWords.map((w, i) => [w.placementId, i % WORDSEARCH_FOUND_COLORS.length])),
  );
  const [foundCellColor, setFoundCellColor] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    grid.foundWords.forEach((w, i) => {
      const colorIndex = i % WORDSEARCH_FOUND_COLORS.length;
      for (const [r, c] of cellsAlongPath(w.startRow, w.startCol, w.startRow + w.dr * (w.word.length - 1), w.startCol + w.dc * (w.word.length - 1))) {
        initial[cellKey(r, c)] = colorIndex;
      }
    });
    return initial;
  });
  const [missCells, setMissCells] = useState<Set<string>>(new Set());
  const [checking, setChecking] = useState(false);
  const [leaderboardRows, setLeaderboardRows] = useState<WordSearchLiveLeaderboardRow[]>([]);
  const [toasts, setToasts] = useState<WordFoundToastItem[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const missTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmittedRef = useRef(false);
  // crypto.randomUUID() HTTPS/localhost зэрэг secure context шаарддаг (HTTP LAN дээр
  // undefined шиднэ) — жижиг харагдацын toast id-д хэт хүнд тул энгийн counter хангалттай.
  const toastIdRef = useRef(0);

  useEffect(() => () => { if (missTimerRef.current) clearTimeout(missTimerRef.current); }, []);

  // Нэг л SSE холболт — leaderboard snapshot ба "бусад тоглогч +1" хөвөгч мэдэгдэл хоёрыг
  // ХОЁУЛАНГ энэ нэг stream дамжуулна (2 тусдаа EventSource нээхээс зайлсхийнэ).
  useEffect(() => {
    const es = new EventSource(`/api/wordsearch/${grid.puzzleId}/stream`);
    es.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type === "leaderboard") {
          setLeaderboardRows(payload.rows);
        } else if (payload.type === "word_found" && payload.userId !== meUserId) {
          toastIdRef.current += 1;
          setToasts((prev) => [...prev, { id: String(toastIdRef.current), name: payload.name || "Тоглогч" }]);
        }
      } catch { /* keepalive comment эсвэл танигдаагүй payload — алгасна */ }
    };
    es.onerror = () => console.debug("wordsearch leaderboard stream алдаа/тасарлаа");
    return () => es.close();
  }, [grid.puzzleId, meUserId]);

  function removeToast(id: string) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  const foundCount = Object.keys(foundColorByPlacement).length;
  const totalCount = grid.words.length;

  // Бүх үг олдмогц хэрэглэгч "Дуусгах" дарахыг хүлээхгүйгээр автоматаар илгээнэ — бүгдийг
  // олоод атлаа "Дуусгах" даралгүй хугацаа алдах эрсдэлээс сэргийлнэ.
  useEffect(() => {
    if (totalCount > 0 && foundCount === totalCount && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      toast.success("Бүх үг олдлоо! Автоматаар илгээж байна...");
      handleSubmit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foundCount, totalCount]);
  const cellSize = grid.gridCols > 20 || grid.gridRows > 20 ? 28 : 34;
  // Үсгэн матрицын бодит өндөр (px) — олох үгсийн жагсаалтыг ЭНЭ өндөрт багтааж, доош
  // сунгахын оронд олон баганад хуваана (grid-ийн gap-тай ЯГ тааруулсан: gap:2 доор).
  const gridHeightPx = grid.gridRows * cellSize + (grid.gridRows - 1) * 2;

  const selectionCells = useMemo(() => {
    if (!selecting) return new Set<string>();
    return new Set(cellsAlongPath(selecting.startRow, selecting.startCol, selecting.endRow, selecting.endCol).map(([r, c]) => cellKey(r, c)));
  }, [selecting]);

  function cellFromPoint(clientX: number, clientY: number): { row: number; col: number } | null {
    const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const cellEl = el?.closest("[data-row]") as HTMLElement | null;
    if (!cellEl) return null;
    return { row: Number(cellEl.dataset.row), col: Number(cellEl.dataset.col) };
  }

  function handlePointerDown(e: React.PointerEvent, row: number, col: number) {
    if (isPending || checking) return;
    containerRef.current?.setPointerCapture(e.pointerId);
    setSelecting({ startRow: row, startCol: col, endRow: row, endCol: col });
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!selecting) return;
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (!cell) return;
    const { endRow, endCol } = clampToStraightLine(selecting.startRow, selecting.startCol, cell.row, cell.col, grid.gridRows, grid.gridCols);
    setSelecting((s) => (s ? { ...s, endRow, endCol } : s));
  }

  function finishSelection() {
    if (!selecting) return;
    const { startRow, startCol, endRow, endCol } = selecting;
    setSelecting(null);
    if (startRow === endRow && startCol === endCol) return; // ганц нүд товшсон — хүчингүй

    setChecking(true);
    findWord(grid.attemptId, startRow, startCol, endRow, endCol)
      .then((res) => {
        setChecking(false);
        if (!res.ok) { toast.error(res.error); return; }
        if (!res.data.found || !res.data.placementId) {
          // Богино visual feedback — "олдсонгүй" гэдгийг тодорхой харуулна (жишээ: эсрэг
          // чиглэлд зурсан үед ямар ч хариу гарахгүй бол "эвдэрсэн" мэт санагдана).
          const missed = new Set(cellsAlongPath(startRow, startCol, endRow, endCol).map(([r, c]) => cellKey(r, c)));
          setMissCells(missed);
          if (missTimerRef.current) clearTimeout(missTimerRef.current);
          missTimerRef.current = setTimeout(() => setMissCells(new Set()), 400);
          return;
        }

        const placementId = res.data.placementId;
        setFoundColorByPlacement((prev) => {
          if (placementId in prev) return prev; // аль хэдийн олдсон — дахин нэмэхгүй
          const colorIndex = Object.keys(prev).length % WORDSEARCH_FOUND_COLORS.length;
          const cells = cellsAlongPath(startRow, startCol, endRow, endCol);
          setFoundCellColor((prevCells) => {
            const next = { ...prevCells };
            for (const [r, c] of cells) next[cellKey(r, c)] = colorIndex;
            return next;
          });
          return { ...prev, [placementId]: colorIndex };
        });
      })
      .catch((err) => {
        setChecking(false);
        console.error("findWord алдаа:", err);
        toast.error("Холболтын алдаа гарлаа.");
      });
  }

  function handleSubmit() {
    start(async () => {
      const res = await submitWordSearchAttempt(grid.attemptId);
      if (!res.ok) { toast.error(res.error); return; }
      router.push(`/wordsearch/attempts/${grid.attemptId}`);
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={grid.title}
        description="Дараалсан нүднүүдийг чирж (drag) шулуун чиглэлд сонгож үг ол. Илгээсний дараа засах боломжгүй."
      />

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {foundCount === totalCount
          ? <span className="flex items-center gap-1 text-green-600 dark:text-green-400"><CheckCircle2 className="h-4 w-4" /> Бүх үг олдлоо</span>
          : <span>{foundCount}/{totalCount} үг олдсон</span>}
      </div>

      <div className="@container">
        <div className="grid gap-6 @3xl:grid-cols-[auto_1fr]">
          {/* Grid */}
          <div className="min-w-0 overflow-x-auto rounded-lg border border-border bg-muted p-3">
            <div
              ref={containerRef}
              className="relative select-none"
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${grid.gridCols}, ${cellSize}px)`,
                gridTemplateRows: `repeat(${grid.gridRows}, ${cellSize}px)`,
                gap: 2,
                touchAction: "none",
              }}
              onPointerMove={handlePointerMove}
              onPointerUp={finishSelection}
              onPointerCancel={() => setSelecting(null)}
            >
              {grid.gridLetters.flatMap((rowLetters, r) =>
                rowLetters.map((letter, c) => {
                  const key = cellKey(r, c);
                  const isSelecting = selectionCells.has(key);
                  const isMiss = missCells.has(key);
                  const foundColorIdx = foundCellColor[key];
                  const colorClass = foundColorIdx !== undefined
                    ? WORDSEARCH_FOUND_COLORS[foundColorIdx]
                    : isMiss
                      ? "bg-destructive/20 border-destructive"
                      : isSelecting
                        ? "bg-primary/20 border-primary"
                        : "bg-background border-border";
                  return (
                    <div
                      key={key}
                      data-row={r}
                      data-col={c}
                      onPointerDown={(e) => handlePointerDown(e, r, c)}
                      className={`flex items-center justify-center rounded-sm border text-sm font-semibold uppercase text-foreground cursor-pointer transition-colors ${colorClass}`}
                      style={{ gridColumn: c + 1, gridRow: r + 1 }}
                    >
                      {letter}
                    </div>
                  );
                }),
              )}
            </div>
          </div>

          {/* Word checklist — торны өндрөөс ХЭТРЭЛГҮЙ, олон баганад хуваана (CSS multi-column,
              browser-ийн auto column-count-оор хэрэгжинэ, шинэ config шаардлагагүй). */}
          <div className="min-w-0 overflow-x-auto">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Олох үгс ({grid.words.length})</h2>
            <ul className="text-sm" style={{ height: gridHeightPx, columnWidth: "9rem", columnGap: "1.5rem" }}>
              {grid.words.map((w) => {
                const found = w.placementId in foundColorByPlacement;
                return (
                  <li
                    key={w.placementId}
                    className="mb-1.5 flex items-center gap-1.5"
                    style={{ breakInside: "avoid" }}
                  >
                    {found && <Check className="h-3.5 w-3.5 shrink-0 text-green-600 dark:text-green-400" />}
                    <span className={found ? "text-muted-foreground/50 line-through" : "text-foreground"}>{w.word}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>

      <WordSearchLeaderboardPanel rows={leaderboardRows} meUserId={meUserId} />
      <WordFoundToastStack toasts={toasts} onExpire={removeToast} />

      <div className="flex justify-end">
        <button
          type="button"
          disabled={isPending || checking}
          onClick={() => setConfirmOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
        >
          {isPending ? "Илгээж байна..." : "Дуусгах"}
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Дуусгах уу?"
        description={
          foundCount < totalCount
            ? `${totalCount - foundCount} үг олоогүй байна. Дуусгасны дараа засах боломжгүй бөгөөд дахин оролдох боломжгүй. Дуусгахуу?`
            : "Дуусгасны дараа засах боломжгүй бөгөөд дахин оролдох боломжгүй. Дуусгахуу?"
        }
        confirmLabel="Дуусгах"
        variant="default"
        onConfirm={handleSubmit}
      />
    </div>
  );
}
