import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getMainFeed, getSidebarFeed } from "@/server/actions/feed";
import { getActiveSession } from "@/lib/rbac";
import { FeedPageClient } from "./_components/FeedPageClient";

export default async function FeedPage() {
  const hdrs    = await headers();
  const session = await getActiveSession(hdrs, { allowPendingPasswordChange: true });
  if (!session?.user?.id) redirect("/login");

  const [mainResult, sidebarResult] = await Promise.all([
    getMainFeed(),
    getSidebarFeed(),
  ]);

  const initialPinned = mainResult.ok ? mainResult.data.pinned : [];
  const initialPosts  = mainResult.ok ? mainResult.data.posts  : [];
  const initialCursor = mainResult.ok ? mainResult.data.nextCursor : null;
  const initialSidebar = sidebarResult.ok
    ? sidebarResult.data
    : { kudos: [], auto: [], polls: [] };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Мэдээллийн урсгал</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Байгууллагын нийтийн мэдээ, мэдрэмж</p>
      </div>
      <FeedPageClient
        initialPinned={initialPinned}
        initialPosts={initialPosts}
        initialCursor={initialCursor}
        initialSidebar={initialSidebar}
        currentUserId={session.user.id}
      />
    </div>
  );
}
