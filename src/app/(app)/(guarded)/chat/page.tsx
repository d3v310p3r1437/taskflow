import { requireSession } from "@/lib/rbac";
import { getMyConversations, getOrgUsersForChat } from "@/server/actions/chat";
import { ChatClient } from "./_components/ChatClient";

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const session = await requireSession();
  const { c } = await searchParams;

  const [convsResult, usersResult] = await Promise.all([
    getMyConversations(),
    getOrgUsersForChat(),
  ]);

  const initialConversations = convsResult.ok ? convsResult.data : [];
  const orgUsers             = usersResult.ok ? usersResult.data : [];

  return (
    // Cancel parent p-6 padding so chat fills the full main area
    <div className="-m-6 overflow-hidden" style={{ height: "calc(100vh - 4rem)" }}>
      <ChatClient
        initialConversations={initialConversations}
        currentUserId={session.user.id}
        orgUsers={orgUsers}
        initialSelectedId={c && initialConversations.some((x) => x.id === c) ? c : null}
      />
    </div>
  );
}
