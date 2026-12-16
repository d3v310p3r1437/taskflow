import { NextRequest } from "next/server";
import { db } from "@/db";
import { asOrg } from "@/db/org-routing";
import { eq, and } from "drizzle-orm";
import { wordsearchPuzzles, wordsearchParticipants } from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";
import { getMyPermissions, getActiveSession } from "@/lib/rbac";
import { isStreamSessionValid, startStreamSessionWatch } from "@/lib/sse/stream-session";
import { wordsearchEmitter } from "@/lib/wordsearch/emitter";
import { getWordSearchLiveLeaderboardRows, getWordSearchPuzzleMode } from "@/lib/wordsearch/live-leaderboard";
import { getWordSearchRaceClaims } from "@/lib/wordsearch/close";
import { getWordSearchWordProgress } from "@/lib/wordsearch/word-progress";
import { isValidUuid } from "@/lib/wordsearch/util";
import { requireModule } from "@/lib/modules/state";

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(req: NextRequest, { params }: Params) {
  const { id: puzzleId } = await params;
  if (!isValidUuid(puzzleId)) return new Response("Үг олдог олдсонгүй.", { status: 404 });

  const session = await getActiveSession(req.headers);
  if (!session?.user) {
    return new Response("Нэвтрэх шаардлагатай.", { status: 401 });
  }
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

  const [puzzle] = await db
    .select({ id: wordsearchPuzzles.id, status: wordsearchPuzzles.status, wordSource: wordsearchPuzzles.wordSource })
    .from(wordsearchPuzzles)
    .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
    .limit(1);
  if (!puzzle) return new Response("Үг олдог олдсонгүй.", { status: 404 });

  // Энэ route хоёр хэрэглэгчийн ангилалд нэгэн зэрэг үйлчилнэ: admin (тоглогчийн
  // жагсаалт харах) ЭСВЭЛ тухайн puzzle-д нэгдсэн тоглогч (leaderboard харах).
  const permissions = await getMyPermissions();
  const isAdmin = permissions.includes("*") || permissions.includes("wordsearch:manage");

  // WS-005: players never see a draft puzzle's stream. RM-10b exception: a puzzle whose words are
  // collected from participants — those who already joined (sent words) follow it while it is
  // collecting and while the admin prepares the grid. Only bare change signals flow then (no
  // leaderboard/progress/claims — see below); each client re-reads what it may see.
  const preGrid = puzzle.status === "draft" || puzzle.status === "collecting";
  if (!isAdmin && preGrid && puzzle.wordSource !== "collect") return new Response("Үг олдог олдсонгүй.", { status: 404 });

  // WS-005: a player removed from the puzzle loses the stream on the next watch tick.
  // RM-07 batch 2: the watch timer runs after the handler returned — scope it explicitly instead of
  // relying on the request context surviving into the timer (wordsearch_participants is under RLS).
  const participantStillIn = () => asOrg(orgId, async () => {
    const [p] = await db
      .select({ id: wordsearchParticipants.id })
      .from(wordsearchParticipants)
      .where(and(
        eq(wordsearchParticipants.puzzleId, puzzleId),
        eq(wordsearchParticipants.userId, userId),
        eq(wordsearchParticipants.organizationId, orgId),
      ))
      .limit(1);
    return !!p;
  });

  if (!isAdmin) {
    const [participant] = await db
      .select({ id: wordsearchParticipants.id })
      .from(wordsearchParticipants)
      .where(and(
        eq(wordsearchParticipants.puzzleId, puzzleId),
        eq(wordsearchParticipants.userId, userId),
        eq(wordsearchParticipants.organizationId, orgId),
      ))
      .limit(1);
    if (!participant) return new Response("Хандах эрхгүй.", { status: 403 });
  }

  const [initialRows, initialProgress, mode] = preGrid
    ? [null, null, null]
    : await Promise.all([
        getWordSearchLiveLeaderboardRows(orgId, puzzleId),
        getWordSearchWordProgress(orgId, puzzleId),
        getWordSearchPuzzleMode(orgId, puzzleId),
      ]);
  // RM-08: claims made between the page render and this connection would otherwise be missed.
  const initialClaims = mode === "race" ? await getWordSearchRaceClaims(orgId, puzzleId) : null;

  const enc = new TextEncoder();
  // `ctrl` is always assigned in `start` before `cancel` can fire
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  let keepAlive: ReturnType<typeof setInterval> | null = null;
  let stopWatch: (() => void) | null = null;
  const cleanup = () => {
    if (keepAlive) clearInterval(keepAlive);
    stopWatch?.();
    wordsearchEmitter.unsubscribe(puzzleId, ctrl);
  };

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      ctrl = c;
      if (initialRows) c.enqueue(enc.encode(`data: ${JSON.stringify({ type: "leaderboard", rows: initialRows })}\n\n`));
      if (initialProgress) c.enqueue(enc.encode(`data: ${JSON.stringify({ type: "word_progress", ...initialProgress })}\n\n`));
      if (initialClaims) c.enqueue(enc.encode(`data: ${JSON.stringify({ type: "claims", claims: initialClaims })}\n\n`));
      wordsearchEmitter.subscribe(puzzleId, c);
      // Keepalive comment — удаан завсарлагаанд идэвхгүй холболт тасрахаас сэргийлнэ
      // (live-quiz-ийн stream/route.ts-тэй ижил 15 сек интервал).
      keepAlive = setInterval(() => {
        try { c.enqueue(enc.encode(`: ping\n\n`)); }
        catch {
          // `cancel()` заримдаа дуудагдахгүй өнгөрдөг (жишээ: сүлжээ гэнэт тасрах) —
          // enqueue амжилтгүй болсон энд ч unsubscribe хийж, орхигдсон controller/Map
          // entry-г цэвэрлэнэ (эс бол emitter-т үхсэн холболт мөнхөд үлдэнэ).
          cleanup();
        }
      }, 15_000);
      // CHAT-007: deactivated user / revoked session → end the stream.
      stopWatch = startStreamSessionWatch(
        async () => (await isStreamSessionValid(sessionToken, userId)) && (isAdmin || (await participantStillIn())),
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
