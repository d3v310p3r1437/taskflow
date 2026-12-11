// In-memory SSE emitter for chat. Single-instance deployment only.
// For multi-instance: replace with Redis pub/sub.

type Entry = {
  ctrls: Set<ReadableStreamDefaultController<Uint8Array>>;
  orgId: string;
};

const g = global as typeof global & {
  _chatControllers?: Map<string, Entry>;
};
if (!g._chatControllers) g._chatControllers = new Map();
const store = g._chatControllers;

const enc = new TextEncoder();

function send(ctrls: Set<ReadableStreamDefaultController<Uint8Array>>, data: Uint8Array) {
  for (const ctrl of ctrls) {
    try { ctrl.enqueue(data); } catch { /* stream already closed */ }
  }
}

export const chatEmitter = {
  subscribe(userId: string, orgId: string, ctrl: ReadableStreamDefaultController<Uint8Array>) {
    const entry = store.get(userId);
    if (entry) {
      entry.ctrls.add(ctrl);
    } else {
      store.set(userId, { ctrls: new Set([ctrl]), orgId });
    }
  },

  // Returns true only when the user's LAST connection is removed (all tabs closed)
  unsubscribe(userId: string, ctrl: ReadableStreamDefaultController<Uint8Array>): boolean {
    const entry = store.get(userId);
    if (!entry) return false;
    entry.ctrls.delete(ctrl);
    if (entry.ctrls.size === 0) {
      store.delete(userId);
      return true;
    }
    return false;
  },

  emit(userId: string, payload: object) {
    const entry = store.get(userId);
    if (!entry) return;
    const data = enc.encode(`data: ${JSON.stringify(payload)}\n\n`);
    send(entry.ctrls, data);
  },

  // Same payload to several users (e.g. everyone a notification was just written for)
  emitToUsers(userIds: Iterable<string>, payload: object) {
    let data: Uint8Array | null = null;
    for (const uid of userIds) {
      const entry = store.get(uid);
      if (!entry) continue;
      data ??= enc.encode(`data: ${JSON.stringify(payload)}\n\n`);
      send(entry.ctrls, data);
    }
  },

  // Broadcast to all connected users in an org, optionally excluding one user
  emitToOrg(orgId: string, payload: object, excludeUserId?: string) {
    const data = enc.encode(`data: ${JSON.stringify(payload)}\n\n`);
    for (const [uid, entry] of store) {
      if (entry.orgId !== orgId) continue;
      if (uid === excludeUserId) continue;
      send(entry.ctrls, data);
    }
  },

  // Returns user IDs that are currently connected in an org
  getOnlineUserIds(orgId: string): string[] {
    const ids: string[] = [];
    for (const [uid, entry] of store) {
      if (entry.orgId === orgId) ids.push(uid);
    }
    return ids;
  },
};
