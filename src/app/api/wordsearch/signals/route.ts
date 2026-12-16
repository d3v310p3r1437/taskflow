import { NextRequest } from "next/server";
import { db } from "@/db";
import { asOrg } from "@/db/org-routing";
import { eq, and, inArray } from "drizzle-orm";
import { wordsearchPuzzles, wordsearchParticipants } from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";
import { getActiveSession } from "@/lib/rbac";
import { isStreamSessionValid, startStreamSessionWatch } from "@/lib/sse/stream-session";
import { wordsearchEmitter } from "@/lib/wordsearch/emitter";
import { isValidUuid } from "@/lib/wordsearch/util";
import { requireModule } from "@/lib/modules/state";

// RM-10b: ONE stream for the /quiz list instead of one EventSource per card — browsers allow only
// ~6 HTTP/1.1 connections per origin, so a user joined to many puzzles would otherwise starve
// server actions and navigation. Subscribes the same controller to every puzzle the user joined
// and forwards only bare change signals; the page re-reads what this user may see on any of them.
const MAX_IDS = 50;
const FORWARDED = new Set(["play_started", "status_changed", "collection_updated", "participant_removed"]);

export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get("ids") ?? "").split(",").filter(isValidUuid);
  const ids = [...new Set(raw)].slice(0, MAX_IDS);
  if (ids.length === 0) return new Response("ids шаардлагатай.", { status: 400 });

  const session = await getActiveSession(req.headers);
  if (!session?.user) return new Response("Нэвтрэх шаардлагатай.", { status: 401 });
  // RM-23: module switched off for this organization → behaves as if the route does not exist.
  try { await requireModule("wordsearch"); } catch { return new Response("Олдсонгүй.", { status: 404 }); }

  const userId = session.user.id;
  const sessionToken = session.session.token;

  const [userRow] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!userRow) return new Response("Хэрэглэгч олдсонгүй.", { status: 404 });
  const orgId = userRow.organizationId;

  // Only puzzles of this org the user joined. Before the grid exists (collecting/draft) only a
  // collect-source puzzle qualifies (WS-005: a bank puzzle's draft stays invisible to players).
  const rows = await db
    .select({ id: wordsearchPuzzles.id, status: wordsearchPuzzles.status, wordSource: wordsearchPuzzles.wordSource })
    .from(wordsearchPuzzles)
    .innerJoin(wordsearchParticipants, and(
      eq(wordsearchParticipants.puzzleId, wordsearchPuzzles.id),
      eq(wordsearchParticipants.userId, userId),
      eq(wordsearchParticipants.organizationId, orgId),
    ))
    .where(and(eq(wordsearchPuzzles.organizationId, orgId), inArray(wordsearchPuzzles.id, ids)));
  const allowed = rows
    .filter((r) => !((r.status === "draft" || r.status === "collecting") && r.wordSource !== "collect"))
    .map((r) => r.id);
  if (allowed.length === 0) return new Response("Хандах эрхгүй.", { status: 403 });

  // The emitter writes raw SSE bytes; this stream forwards only the signal types above
  // (leaderboard/claims/progress stay on the per-puzzle stream).
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let out!: ReadableStreamDefaultController<Uint8Array>;
  const taps: { puzzleId: string; ctrl: ReadableStreamDefaultController<Uint8Array> }[] = [];
  let keepAlive: ReturnType<typeof setInterval> | null = null;
  let stopWatch: (() => void) | null = null;
  const cleanup = () => {
    if (keepAlive) clearInterval(keepAlive);
    stopWatch?.();
    for (const t of taps) wordsearchEmitter.unsubscribe(t.puzzleId, t.ctrl);
    taps.length = 0;
  };

  const stillJoined = () => asOrg(orgId, async () => {
    const left = await db
      .select({ id: wordsearchParticipants.id })
      .from(wordsearchParticipants)
      .where(and(
        inArray(wordsearchParticipants.puzzleId, allowed),
        eq(wordsearchParticipants.userId, userId),
        eq(wordsearchParticipants.organizationId, orgId),
      ))
      .limit(1);
    return left.length > 0;
  });

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      out = c;
      for (const puzzleId of allowed) {
        // A minimal controller-like tap: the emitter only calls enqueue().
        const tap = {
          enqueue(chunk: Uint8Array) {
            const text = dec.decode(chunk);
            const m = /^data: ([\s\S]*)\n\n$/.exec(text);
            if (!m) return;
            try {
              const payload = JSON.parse(m[1]) as { type?: string };
              if (!payload.type || !FORWARDED.has(payload.type)) return;
              out.enqueue(enc.encode(`data: ${JSON.stringify({ type: payload.type, puzzleId })}\n\n`));
            } catch { /* not JSON — ignore */ }
          },
        } as unknown as ReadableStreamDefaultController<Uint8Array>;
        taps.push({ puzzleId, ctrl: tap });
        wordsearchEmitter.subscribe(puzzleId, tap);
      }
      keepAlive = setInterval(() => {
        try { c.enqueue(enc.encode(`: ping\n\n`)); } catch { cleanup(); }
      }, 15_000);
      stopWatch = startStreamSessionWatch(
        async () => (await isStreamSessionValid(sessionToken, userId)) && (await stillJoined()),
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
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
