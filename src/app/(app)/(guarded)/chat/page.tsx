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
    // Cancel <main>'s padding (p-4 / md:p-6) so chat fills the full main area
    <div className="-m-4 h-[calc(100%+2rem)] overflow-hidden md:-m-6 md:h-[calc(100%+3rem)]">
      <ChatClient
        initialConversations={initialConversations}
        currentUserId={session.user.id}
        orgUsers={orgUsers}
        initialSelectedId={c && initialConversations.some((x) => x.id === c) ? c : null}
      />
    </div>
  );
}
