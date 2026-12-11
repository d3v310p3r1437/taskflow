import { chatEmitter } from "@/lib/chat-emitter";
import { LIVE_PREFIX } from "@/lib/notifications/live-kinds";

/**
 * Content-free "something you can see changed" signal to the open tabs of `userIds`, over the
 * app-wide user stream (/api/chat/stream). Clients re-read what they may see; the bell ignores it.
 * In-memory, single instance — a missed signal only delays the update until the next load / refocus.
 */
export function signalLive(userIds: Iterable<string>, topic: string): void {
  try { chatEmitter.emitToUsers(new Set(userIds), { type: "notification", kind: `${LIVE_PREFIX}${topic}` }); } catch { /* best effort */ }
}
