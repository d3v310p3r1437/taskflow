import { NextRequest } from "next/server";
import { db } from "@/db";
import { eq, and } from "drizzle-orm";
import { liveParticipants, liveSessions } from "@/db/schema/quiz";
import { users } from "@/db/schema/users";
import { liveQuizEmitter } from "@/lib/live-quiz-emitter";
import { getActiveSession } from "@/lib/rbac";
import { isStreamSessionValid, startStreamSessionWatch } from "@/lib/sse/stream-session";
import { getLiveSessionStatePayload } from "@/lib/live-quiz-queries";
import { ensureLiveQuizTickRunning } from "@/lib/live-quiz-tick";
import { requireModule } from "@/lib/modules/state";

interface Params {
  params: Promise<{ sessionId: string }>;
}

export async function GET(req: NextRequest, { params }: Params) {
  const { sessionId } = await params;

  const session = await getActiveSession(req.headers);
  if (!session?.user) {
    return new Response("Нэвтрэх шаардлагатай.", { status: 401 });
  }

  // RM-23: module switched off for this organization → behaves as if the route does not exist.
  try { await requireModule("quiz"); } catch { return new Response("Олдсонгүй.", { status: 404 }); }

  const userId = session.user.id;
  const sessionToken = session.session.token;

  const [userRow] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!userRow) return new Response("Хэрэглэгч олдсонгүй.", { status: 404 });
  const orgId = userRow.organizationId;

  // Verify session belongs to org
  const [liveSession] = await db
    .select({ id: liveSessions.id, createdBy: liveSessions.createdBy })
    .from(liveSessions)
    .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
    .limit(1);
  if (!liveSession) return new Response("Сесс олдсонгүй.", { status: 404 });

  // Verify user is a participant
  const [participant] = await db
    .select({ id: liveParticipants.id })
    .from(liveParticipants)
    .where(and(
      eq(liveParticipants.sessionId, sessionId),
      eq(liveParticipants.userId, userId),
    ))
    .limit(1);

  if (!participant) {
    return new Response("Та уралдаанд нэгдээгүй байна.", { status: 403 });
  }

  // QUIZ-012: сервер дахин асахад in-memory tick устдаг — холбогдох бүрт idempotent сэргээнэ.
  ensureLiveQuizTickRunning();

  // Build initial state for reconnect
  const initialState = await getLiveSessionStatePayload(
    sessionId,
    userId,
    userId,
  );

  const enc = new TextEncoder();
  // `ctrl` is always assigned in `start` before `cancel` can fire
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  let keepAlive: ReturnType<typeof setInterval> | null = null;
  let stopWatch: (() => void) | null = null;
  const cleanup = () => {
    if (keepAlive) clearInterval(keepAlive);
    stopWatch?.();
    liveQuizEmitter.unsubscribe(sessionId, userId, ctrl);
  };

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      ctrl = c;
      if (initialState) {
        c.enqueue(enc.encode(`data: ${JSON.stringify({ type: "session_state", ...initialState })}\n\n`));
      }
      liveQuizEmitter.subscribe(sessionId, userId, c);
      // Keepalive comment — удаан завсарлагаанд (асуултын хугацаа + 5 сек дүн) идэвхгүй
      // холболт тасарч эвент алдагдахаас сэргийлнэ
      keepAlive = setInterval(() => {
        try { c.enqueue(enc.encode(`: ping\n\n`)); }
        catch { cleanup(); }
      }, 15_000);
      // CHAT-007: deactivated user / revoked session → end the stream.
      stopWatch = startStreamSessionWatch(
        () => isStreamSessionValid(sessionToken, userId),
        () => {
          cleanup();
          try { c.close(); } catch { /* already closed */ }
        },
      );
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type":  "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection":    "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
