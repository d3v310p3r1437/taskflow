// In-memory SSE emitter for word search puzzles. Single-instance deployment only.
// Keyed by puzzleId → Set<controller> — эвент бүр тухайн puzzle-ийн ХОЛБОГДСОН БҮХ
// хэрэглэгч рүү broadcast хийгдэнэ (тоглогч + admin ялгалгүй, зорилгоороо ялгана —
// live-quiz-emitter.ts-ийн userId давхарга ЭНД ХЭРЭГГҮЙ, учир нь emitToUser
// (жишээ: "you_were_removed") зориулалттай эвент байхгүй).
import { asOrg } from "@/db/org-routing";

type PuzzleEntry = Set<ReadableStreamDefaultController<Uint8Array>>;

const g = global as typeof global & {
  _wordsearchControllers?: Map<string, PuzzleEntry>;
  _wordsearchBroadcastTimers?: Map<string, ReturnType<typeof setTimeout>>;
};
if (!g._wordsearchControllers) g._wordsearchControllers = new Map();
if (!g._wordsearchBroadcastTimers) g._wordsearchBroadcastTimers = new Map();
const store = g._wordsearchControllers;
const debounceTimers = g._wordsearchBroadcastTimers;

const enc = new TextEncoder();

export const wordsearchEmitter = {
  subscribe(puzzleId: string, ctrl: ReadableStreamDefaultController<Uint8Array>) {
    if (!store.has(puzzleId)) store.set(puzzleId, new Set());
    store.get(puzzleId)!.add(ctrl);
  },

  unsubscribe(puzzleId: string, ctrl: ReadableStreamDefaultController<Uint8Array>) {
    const entry = store.get(puzzleId);
    if (!entry) return;
    entry.delete(ctrl);
    if (entry.size === 0) store.delete(puzzleId);
  },

  emitToPuzzle(puzzleId: string, payload: object) {
    const entry = store.get(puzzleId);
    if (!entry) return;
    const data = enc.encode(`data: ${JSON.stringify(payload)}\n\n`);
    for (const ctrl of entry) {
      try { ctrl.enqueue(data); } catch { /* stream already closed */ }
    }
  },

  // Найман тоглогч зэрэг үг олох мэт "burst" үед puzzle бүрд ganц trailing debounce-оор
  // leaderboard дахин тооцоолол+broadcast хийнэ (findWord тутамд ганцаарчлан явуулахаас
  // 200 concurrent user хэмжээнд хэт олон query/мессеж үүсэхээс сэргийлнэ). `fn` дотроо
  // алдаа шидвэл энд catch хийж зуучилна (findWord нь эндээс алдаа гарсныг мэдэхгүй ч,
  // unhandled rejection-оор процесс унахаас сэргийлэх нь чухал).
  // RLS stage 3 (RM-07 batch 2): the callback fires after the request — `fn` runs inside
  // asOrg(orgId) so its routed `db` queries (leaderboard) see the puzzle's organization.
  scheduleBroadcast(puzzleId: string, orgId: string, fn: () => Promise<void>, delayMs = 1500) {
    const existing = debounceTimers.get(puzzleId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      debounceTimers.delete(puzzleId);
      void asOrg(orgId, fn).catch((err) => console.error("wordsearch broadcast алдаа:", err));
    }, delayMs);
    debounceTimers.set(puzzleId, timer);
  },
};
