// In-memory SSE emitter for chat. Single-instance deployment only.
// For multi-instance: replace with Redis pub/sub.

const g = global as typeof global & {
  _chatControllers?: Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>;
};
if (!g._chatControllers) g._chatControllers = new Map();
const store = g._chatControllers;

const enc = new TextEncoder();

export const chatEmitter = {
  subscribe(userId: string, ctrl: ReadableStreamDefaultController<Uint8Array>) {
    if (!store.has(userId)) store.set(userId, new Set());
    store.get(userId)!.add(ctrl);
  },

  unsubscribe(userId: string, ctrl: ReadableStreamDefaultController<Uint8Array>) {
    store.get(userId)?.delete(ctrl);
    if (store.get(userId)?.size === 0) store.delete(userId);
  },

  emit(userId: string, payload: object) {
    const set = store.get(userId);
    if (!set) return;
    const data = enc.encode(`data: ${JSON.stringify(payload)}\n\n`);
    for (const ctrl of set) {
      try { ctrl.enqueue(data); } catch { /* stream already closed */ }
    }
  },
};
