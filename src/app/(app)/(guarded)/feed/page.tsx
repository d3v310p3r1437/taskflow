import { headers } from "next/headers";
import { auth } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { getFeed } from "@/server/actions/feed";
import { FeedPageClient } from "./_components/FeedPageClient";

export default async function FeedPage() {
  const hdrs    = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  if (!session?.user?.id) redirect("/login");

  const result = await getFeed();
  const initialPosts  = result.ok ? result.data.posts  : [];
  const initialCursor = result.ok ? result.data.nextCursor : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Мэдээллийн урсгал</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Байгууллагын нийтийн мэдээ, мэдрэмж</p>
      </div>
      <FeedPageClient
        initialPosts={initialPosts}
        initialCursor={initialCursor}
        currentUserId={session.user.id}
      />
    </div>
  );
}
