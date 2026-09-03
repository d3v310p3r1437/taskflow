// In-memory SSE emitter for word search puzzles. Single-instance deployment only.
// Keyed by puzzleId → Set<controller> — эвент бүр тухайн puzzle-ийн ХОЛБОГДСОН БҮХ
// хэрэглэгч рүү broadcast хийгдэнэ (тоглогч + admin ялгалгүй, зорилгоороо ялгана —
// live-quiz-emitter.ts-ийн userId давхарга ЭНД ХЭРЭГГҮЙ, учир нь emitToUser
// (жишээ: "you_were_removed") зориулалттай эвент байхгүй).

type PuzzleEntry = Set<ReadableStreamDefaultController<Uint8Array>>;

const g = global as typeof global & {
  _wordsearchControllers?: Map<string, PuzzleEntry>;
};
if (!g._wordsearchControllers) g._wordsearchControllers = new Map();
const store = g._wordsearchControllers;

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
};
