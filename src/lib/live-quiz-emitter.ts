// In-memory SSE emitter for live quiz sessions. Single-instance deployment only.
// Keyed by sessionId → userId → Set<controller>.

type SessionEntry = {
  users: Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>;
};

const g = global as typeof global & {
  _liveQuizControllers?: Map<string, SessionEntry>;
};
if (!g._liveQuizControllers) g._liveQuizControllers = new Map();
const store = g._liveQuizControllers;

const enc = new TextEncoder();

function sendToSet(
  ctrls: Set<ReadableStreamDefaultController<Uint8Array>>,
  data: Uint8Array,
) {
  for (const ctrl of ctrls) {
    try { ctrl.enqueue(data); } catch { /* stream already closed */ }
  }
}

export const liveQuizEmitter = {
  subscribe(
    sessionId: string,
    userId: string,
    ctrl: ReadableStreamDefaultController<Uint8Array>,
  ) {
    if (!store.has(sessionId)) store.set(sessionId, { users: new Map() });
    const entry = store.get(sessionId)!;
    if (!entry.users.has(userId)) entry.users.set(userId, new Set());
    entry.users.get(userId)!.add(ctrl);
  },

  unsubscribe(
    sessionId: string,
    userId: string,
    ctrl: ReadableStreamDefaultController<Uint8Array>,
  ) {
    const entry = store.get(sessionId);
    if (!entry) return;
    const set = entry.users.get(userId);
    if (!set) return;
    set.delete(ctrl);
    if (set.size === 0) entry.users.delete(userId);
    if (entry.users.size === 0) store.delete(sessionId);
  },

  emitToSession(sessionId: string, payload: object) {
    const entry = store.get(sessionId);
    if (!entry) return;
    const data = enc.encode(`data: ${JSON.stringify(payload)}\n\n`);
    for (const ctrls of entry.users.values()) {
      sendToSet(ctrls, data);
    }
  },

  emitToUser(sessionId: string, userId: string, payload: object) {
    const entry = store.get(sessionId);
    if (!entry) return;
    const ctrls = entry.users.get(userId);
    if (!ctrls) return;
    const data = enc.encode(`data: ${JSON.stringify(payload)}\n\n`);
    sendToSet(ctrls, data);
  },

  getConnectedUserIds(sessionId: string): string[] {
    const entry = store.get(sessionId);
    if (!entry) return [];
    return [...entry.users.keys()];
  },
};
