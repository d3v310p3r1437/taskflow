import { headers } from "next/headers";
import { chatEmitter } from "@/lib/chat-emitter";
import { getSessionOrgId, getActiveSession } from "@/lib/rbac";
import { isStreamSessionValid, startStreamSessionWatch } from "@/lib/sse/stream-session";
import { isModuleEnabled } from "@/lib/modules/state";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const hdrs    = await headers();
  const session = await getActiveSession(hdrs);

  if (!session?.user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }

  const userId = session.user.id;
  const sessionToken = session.session.token;
  let orgId: string;
  try {
    orgId = await getSessionOrgId();
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  // RM-23: this is also the app-wide user stream for core notification signals (src/lib/notify.ts,
  // src/lib/live-signal.ts), so it stays open when the chat module is off — but carries no chat:
  // no presence snapshot / online-offline broadcast (chat actions are blocked, so no chat events).
  const chatOn = await isModuleEnabled(orgId, "chat");

  const enc = new TextEncoder();

  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let stopWatch: (() => void) | null = null;
  let cleanedUp = false;

  // Shared by cancel() (client left) and the session watch (server ends the stream).
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    stopWatch?.();
    // Only emit offline when ALL tabs/connections for this user are gone
    const fullyGone = chatEmitter.unsubscribe(userId, ctrl);
    if (fullyGone && chatOn) {
      chatEmitter.emitToOrg(orgId, { type: "presence_changed", userId, status: "offline" }, userId);
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      ctrl = c;
      chatEmitter.subscribe(userId, orgId, ctrl);
      ctrl.enqueue(enc.encode(": connected\n\n"));

      if (chatOn) {
        // Send current online users in this org to the connecting user
        const onlineIds = chatEmitter.getOnlineUserIds(orgId);
        ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ type: "presence_update", onlineUserIds: onlineIds })}\n\n`));

        // Notify other org members that this user came online
        chatEmitter.emitToOrg(orgId, { type: "presence_changed", userId, status: "online" }, userId);
      }

      heartbeatTimer = setInterval(() => {
        try {
          ctrl.enqueue(enc.encode(": heartbeat\n\n"));
        } catch {
          cleanup(); // dead connection (cancel() is not always called)
        }
      }, 25_000);

      // CHAT-007: deactivated user / revoked session → stop delivering messages.
      stopWatch = startStreamSessionWatch(
        () => isStreamSessionValid(sessionToken, userId),
        () => {
          cleanup();
          try { ctrl.close(); } catch { /* already closed */ }
        },
      );
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type":      "text/event-stream",
      "Cache-Control":     "no-cache, no-transform",
      "Connection":        "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
