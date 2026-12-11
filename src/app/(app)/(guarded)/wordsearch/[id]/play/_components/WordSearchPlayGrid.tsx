"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Check, Zap } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { findWord, submitWordSearchAttempt } from "@/server/actions/wordsearch-play";
import type { PlayGrid } from "@/server/actions/wordsearch-play";
import { WORDSEARCH_FOUND_COLORS, foundCellClass } from "@/lib/wordsearch/colors";
import { WordSearchLeaderboardPanel } from "./WordSearchLeaderboardPanel";
import { WordFoundToastStack, type WordFoundToastItem } from "../../../_components/WordFoundToast";
import type { WordSearchLiveLeaderboardRow } from "@/lib/wordsearch/live-leaderboard";
import type { WordSearchWordProgress } from "@/lib/wordsearch/word-progress";
import type { WordSearchRaceClaim } from "@/lib/wordsearch/close";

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
  // U-15: every found word that covers a cell, in finding order (overlaps keep earlier colours)
  const [foundCellColor, setFoundCellColor] = useState<Record<string, number[]>>(() => {
    const initial: Record<string, number[]> = {};
    grid.foundWords.forEach((w, i) => {
      const colorIndex = i % WORDSEARCH_FOUND_COLORS.length;
      for (const [r, c] of cellsAlongPath(w.startRow, w.startCol, w.startRow + w.dr * (w.word.length - 1), w.startCol + w.dc * (w.word.length - 1))) {
        (initial[cellKey(r, c)] ??= []).push(colorIndex);
      }
    });
    return initial;
  });
  const [missCells, setMissCells] = useState<Set<string>>(new Set());
  const race = grid.mode === "race";
  // RM-08: words other players took first (race mode) — shown greyed on the grid with the name.
  const [claims, setClaims] = useState<Record<string, WordSearchRaceClaim>>(() =>
    Object.fromEntries(grid.claims.map((c) => [c.placementId, c])),
  );
  const [checking, setChecking] = useState(false);
  const [leaderboardRows, setLeaderboardRows] = useState<WordSearchLiveLeaderboardRow[]>([]);
  const [toasts, setToasts] = useState<WordFoundToastItem[]>([]);
  const [wordProgress, setWordProgress] = useState<WordSearchWordProgress>({ participantCount: 0, counts: {} });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const missTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmittedRef = useRef(false);
  const closedRef = useRef(false);
  // crypto.randomUUID() HTTPS/localhost зэрэг secure context шаарддаг (HTTP LAN дээр
  // undefined шиднэ) — жижиг харагдацын toast id-д хэт хүнд тул энгийн counter хангалттай.
  const toastIdRef = useRef(0);
  // ЭНЭ таб/холболтын өвөрмөц тэмдэг — findWord()-д дамжуулж, "word_found" broadcast өөрөө
  // буцаад ирэхэд "+1" toast-аа ӨӨРТӨӨ ХАРУУЛАХГҮЙ байхад ашиглана (userId-аар ШҮҮВЭЛ нэг
  // хэрэглэгч 2 таб/browser нээх үед хоёулаа хоорондоо дарагдана байсан тул сольсон).
  const clientIdRef = useRef<string>(
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
  );

  useEffect(() => () => { if (missTimerRef.current) clearTimeout(missTimerRef.current); }, []);

  // Нэг л SSE холболт — leaderboard/word_progress snapshot ба "бусад тоглогч +1" хөвөгч
  // мэдэгдэл бүгдийг ЭНЭ нэг stream дамжуулна (тусдаа EventSource нээхээс зайлсхийнэ).
  useEffect(() => {
    const es = new EventSource(`/api/wordsearch/${grid.puzzleId}/stream`);
    es.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type === "leaderboard") {
          setLeaderboardRows(payload.rows);
        } else if (payload.type === "word_progress") {
          setWordProgress({ participantCount: payload.participantCount, counts: payload.counts });
        } else if (payload.type === "word_claimed" && payload.claim?.userId !== meUserId) {
          const claim = payload.claim as WordSearchRaceClaim;
          setClaims((prev) => (claim.placementId in prev ? prev : { ...prev, [claim.placementId]: claim }));
        } else if (payload.type === "claims") {
          const list = (payload.claims as WordSearchRaceClaim[]).filter((c) => c.userId !== meUserId);
          setClaims((prev) => ({ ...prev, ...Object.fromEntries(list.map((c) => [c.placementId, c])) }));
        } else if (payload.type === "closed") {
          // The puzzle is over (admin closed it, or every race word was taken): the score is final.
          if (!closedRef.current) {
            closedRef.current = true;
            toast.info(payload.reason === "all_claimed" ? "Бүх үг авагдлаа — уралдаан дууслаа." : "Тоглолт хаагдлаа.");
            router.push(`/wordsearch/attempts/${grid.attemptId}`);
          }
        } else if (payload.type === "word_found" && payload.originClientId !== clientIdRef.current) {
          toastIdRef.current += 1;
          setToasts((prev) => [...prev, { id: String(toastIdRef.current), name: payload.name || "Тоглогч" }]);
        }
      } catch { /* keepalive comment эсвэл танигдаагүй payload — алгасна */ }
    };
    es.onerror = () => console.debug("wordsearch leaderboard stream алдаа/тасарлаа");
    return () => es.close();
  }, [grid.puzzleId, grid.attemptId, meUserId, router]);

  function removeToast(id: string) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  const foundCount = Object.keys(foundColorByPlacement).length;
  const totalCount = grid.words.length;
  const takenByOthers = Object.keys(claims).filter((id) => !(id in foundColorByPlacement)).length;
  const remainingCount = totalCount - foundCount - (race ? takenByOthers : 0);

  // Cells of words other players took (race) — greyed unless one of my own words covers them.
  const claimedCells = useMemo(() => {
    const set = new Set<string>();
    for (const c of Object.values(claims)) {
      for (const [r, col] of cellsAlongPath(c.startRow, c.startCol, c.startRow + c.dr * (c.word.length - 1), c.startCol + c.dc * (c.word.length - 1))) {
        set.add(cellKey(r, col));
      }
    }
    return set;
  }, [claims]);

  // Бүх үг олдмогц хэрэглэгч "Дуусгах" дарахыг хүлээхгүйгээр автоматаар илгээнэ — бүгдийг
  // олоод атлаа "Дуусгах" даралгүй хугацаа алдах эрсдэлээс сэргийлнэ.
  useEffect(() => {
    // Race mode: the server closes the puzzle for everyone once every word is taken.
    if (!race && totalCount > 0 && foundCount === totalCount && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      toast.success("Бүх үг олдлоо! Автоматаар илгээж байна...");
      handleSubmit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foundCount, totalCount]);
  // RM-08: every word is taken — the server closes the race; if the "closed" event was missed,
  // a refresh lets the play page (which retries the close) send this player to the result.
  useEffect(() => {
    if (!race || remainingCount > 0 || closedRef.current) return;
    const t = setTimeout(() => { if (!closedRef.current) router.refresh(); }, 2500);
    return () => clearTimeout(t);
  }, [race, remainingCount, router]);
  const cellSize = grid.gridCols > 20 || grid.gridRows > 20 ? 28 : 34;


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
    findWord(grid.attemptId, startRow, startCol, endRow, endCol, clientIdRef.current)
      .then((res) => {
        setChecking(false);
        if (!res.ok) { toast.error(res.error); return; }
        const takenBy = res.data.takenBy;
        if (takenBy) {
          setClaims((prev) => (takenBy.placementId in prev ? prev : { ...prev, [takenBy.placementId]: takenBy }));
          toast.info(`«${takenBy.word}» үгийг ${takenBy.name} түрүүлж авсан.`);
          return;
        }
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
        // Pure updaters (StrictMode may run them twice): decide from the current render state.
        if (placementId in foundColorByPlacement) return; // аль хэдийн олдсон — дахин нэмэхгүй
        const colorIndex = Object.keys(foundColorByPlacement).length % WORDSEARCH_FOUND_COLORS.length;
        const cells = cellsAlongPath(startRow, startCol, endRow, endCol);
        setFoundColorByPlacement((prev) => (placementId in prev ? prev : { ...prev, [placementId]: colorIndex }));
        setFoundCellColor((prevCells) => {
          const next = { ...prevCells };
          for (const [r, c] of cells) {
            const stack = next[cellKey(r, c)] ?? [];
            if (stack[stack.length - 1] !== colorIndex) next[cellKey(r, c)] = [...stack, colorIndex];
          }
          return next;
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
        description={race
          ? "Уралдаант горим: үгийг анх олсон хүн л авна. Нүднүүдийг чирж шулуун чиглэлд сонгоно уу."
          : "Дараалсан нүднүүдийг чирж (drag) шулуун чиглэлд сонгож үг ол. Илгээсний дараа засах боломжгүй."}
      />

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {race ? (
          <span className="flex items-center gap-1">
            <Zap className="h-4 w-4 text-warning" aria-hidden />
            Та {foundCount} үг авсан · {remainingCount} үг үлдсэн
          </span>
        ) : foundCount === totalCount
          ? <span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-4 w-4" /> Бүх үг олдлоо</span>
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
                  const foundColors = foundCellColor[key];
                  const colorClass = foundColors?.length
                    ? foundCellClass(foundColors)
                    : claimedCells.has(key) && !isSelecting && !isMiss
                      ? "bg-muted border-dashed border-muted-foreground/50 text-muted-foreground"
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

          {/* Word checklist — CSS Grid `auto-fill` (JS multi-column/CSS `columns` ХОЁУЛАНГ нь
              турша орхисон): grid item бүр АТОМИК байрлагддаг тул НЭГ Ч карт хэзээ ч хоёр
              баганад "хуваагдах"/тасрах боломжгүй (өмнөх CSS `columns`+`break-inside:avoid`
              зарим тохиолдолд яг үүнийг хийдэг байсан). Мөн `minmax(9.5rem,1fr)` өргөнд
              тааруулж хэдэн багана багтахыг АВТОМАТААР шийднэ (JS-ийн өндрөөр тооцсон
              rowsPerColumn arithmetic буруу гарч БҮГД 1 баганад шахагддаг асуудлыг давхар
              засав). */}
          <div className="min-w-0">
            <h2 className="mb-2 text-sm font-semibold text-foreground">Олох үгс ({grid.words.length})</h2>
            <div
              className="grid gap-x-6 gap-y-1.5"
              style={{ gridTemplateColumns: "repeat(auto-fill, minmax(9.5rem, 1fr))" }}
            >
              {grid.words.map((w) => {
                const found = w.placementId in foundColorByPlacement;
                const takenBy = !found ? claims[w.placementId] : undefined;
                // "Хэдэн оролцогчоос хэд нь тааcан" — тухайн үгийг олсон ӨӨР ӨӨРИЙН
                // тоглогчийн тоо, картын дотор badge-аар. word_progress SSE-ээр live ирнэ.
                const foundByCount = wordProgress.counts[w.placementId] ?? 0;
                const total = wordProgress.participantCount;
                const allFound = total > 0 && foundByCount >= total;
                return (
                  <div
                    key={w.placementId}
                    className={`relative flex items-center gap-1.5 rounded-md border border-border bg-card py-1 pl-2 ${race ? "pr-2" : "pr-7"}`}
                  >
                    {found && <Check className="h-3.5 w-3.5 shrink-0 text-success" />}
                    <span className={`truncate ${found || takenBy ? "text-muted-foreground line-through" : "text-foreground"}`}>{w.word}</span>
                    {takenBy && (
                      <span className="ml-auto shrink-0 text-[10px] text-muted-foreground" title={`${takenBy.name} авсан`}>
                        {takenBy.name}
                      </span>
                    )}
                    {!race && total > 0 && (
                      <span
                        title={`${foundByCount}/${total} оролцогч тааcан`}
                        className={`absolute right-1 top-1/2 -translate-y-1/2 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-semibold leading-none ${
                          allFound ? "bg-success text-success-foreground" : "bg-primary text-primary-foreground"
                        }`}
                      >
                        {foundByCount}/{total}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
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
          race
            ? "Дуусгасны дараа үлдсэн үгсийг авах боломжгүй. Таны оноо = авсан үгийн тоо. Дуусгах уу?"
            : foundCount < totalCount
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
