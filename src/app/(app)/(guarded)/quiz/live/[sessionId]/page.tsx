import { redirect } from "next/navigation";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { joinLiveSession, getLiveSessionState } from "@/server/actions/quiz-live";
import { LiveQuizClient } from "./_components/LiveQuizClient";
import { db } from "@/db";
import { eq, and } from "drizzle-orm";
import { liveSessions } from "@/db/schema/quiz";
import { getLobbyInfo } from "@/lib/live-quiz-queries";

interface Props {
  params: Promise<{ sessionId: string }>;
}

export default async function LiveQuizPage({ params }: Props) {
  const { sessionId } = await params;

  let session;
  try {
    session = await requireSession();
  } catch {
    redirect("/login");
  }

  // Determine host + participation preference BEFORE joining
  const orgId = await getSessionOrgId();
  const [liveSession] = await db
    .select({ createdBy: liveSessions.createdBy, hostPlays: liveSessions.hostPlays })
    .from(liveSessions)
    .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
    .limit(1);
  if (!liveSession) {
    redirect("/quiz");
  }
  const isHost = liveSession.createdBy === session.user.id;

  // Зохион байгуулагч "өөрөө оролцохгүй" сонгосон бол join хийхгүй — зөвхөн ажиглагч
  // (оноогүй, леадербордод орохгүй). Бусад тохиолдолд idempotent auto-join.
  const isObserverHost = isHost && !liveSession.hostPlays;
  if (!isObserverHost) {
    const joinResult = await joinLiveSession(sessionId);
    if (!joinResult.ok) {
      redirect(`/quiz?error=${encodeURIComponent(joinResult.error)}`);
    }
  }

  const stateResult = await getLiveSessionState(sessionId);
  if (!stateResult.ok) {
    redirect("/quiz");
  }

  const lobbyInfo = await getLobbyInfo(sessionId, orgId);

  return (
    <LiveQuizClient
      sessionId={sessionId}
      userId={session.user.id}
      isHost={isHost}
      initialState={stateResult.data}
      lobbyInfo={lobbyInfo}
    />
  );
}
