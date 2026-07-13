import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/lib/auth/server";
import { getRequestById } from "@/server/actions/service-requests";
import { RequestDetail } from "../_components/RequestDetail";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function RequestDetailPage({ params }: Props) {
  const { id } = await params;

  const hdrs    = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  if (!session?.user) notFound();

  const result = await getRequestById(id);
  if (!result.ok) notFound();

  return (
    <div className="max-w-3xl">
      <RequestDetail request={result.data} currentUserId={session.user.id} />
    </div>
  );
}
