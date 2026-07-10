import { headers } from "next/headers";
import { auth } from "@/lib/auth/server";
import { chatEmitter } from "@/lib/chat-emitter";
import { getSessionOrgId } from "@/lib/rbac";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const hdrs    = await headers();
  const session = await auth.api.getSession({ headers: hdrs });

  if (!session?.user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }

  const userId = session.user.id;
  let orgId: string;
  try {
    orgId = await getSessionOrgId();
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  const enc = new TextEncoder();

  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      ctrl = c;
      chatEmitter.subscribe(userId, orgId, ctrl);
      ctrl.enqueue(enc.encode(": connected\n\n"));

      // Send current online users in this org to the connecting user
      const onlineIds = chatEmitter.getOnlineUserIds(orgId);
      ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ type: "presence_update", onlineUserIds: onlineIds })}\n\n`));

      // Notify other org members that this user came online
      chatEmitter.emitToOrg(orgId, { type: "presence_changed", userId, status: "online" }, userId);

      heartbeatTimer = setInterval(() => {
        try {
          ctrl.enqueue(enc.encode(": heartbeat\n\n"));
        } catch {
          if (heartbeatTimer) clearInterval(heartbeatTimer);
        }
      }, 25_000);
    },
    cancel() {
      // Only emit offline when ALL tabs/connections for this user are gone
      const fullyGone = chatEmitter.unsubscribe(userId, ctrl);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (fullyGone) {
        chatEmitter.emitToOrg(orgId, { type: "presence_changed", userId, status: "offline" }, userId);
      }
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
