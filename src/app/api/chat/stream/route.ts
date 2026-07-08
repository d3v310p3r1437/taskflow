import { headers } from "next/headers";
import { auth } from "@/lib/auth/server";
import { chatEmitter } from "@/lib/chat-emitter";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const hdrs    = await headers();
  const session = await auth.api.getSession({ headers: hdrs });

  if (!session?.user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }

  const userId = session.user.id;
  const enc    = new TextEncoder();

  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      ctrl = c;
      chatEmitter.subscribe(userId, ctrl);
      ctrl.enqueue(enc.encode(": connected\n\n"));

      heartbeatTimer = setInterval(() => {
        try {
          ctrl.enqueue(enc.encode(": heartbeat\n\n"));
        } catch {
          if (heartbeatTimer) clearInterval(heartbeatTimer);
        }
      }, 25_000);
    },
    cancel() {
      chatEmitter.unsubscribe(userId, ctrl);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type":    "text/event-stream",
      "Cache-Control":   "no-cache, no-transform",
      "Connection":      "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
