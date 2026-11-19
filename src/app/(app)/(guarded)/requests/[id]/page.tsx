import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getRequestById, getOrgUsersForRequest } from "@/server/actions/service-requests";
import { getActiveSession } from "@/lib/rbac";
import { RequestDetail } from "../_components/RequestDetail";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function RequestDetailPage({ params }: Props) {
  const { id } = await params;

  const hdrs    = await headers();
  const session = await getActiveSession(hdrs, { allowPendingPasswordChange: true });
  if (!session?.user) notFound();

  const result = await getRequestById(id);
  if (!result.ok) notFound();

  // Q-28: request:manage may move an open request to another employee
  const isOpen = result.data.status === "new" || result.data.status === "in_progress";
  const reassignUsers = result.data.viewerCanManage && isOpen
    ? await getOrgUsersForRequest().then((r) => (r.ok ? r.data : []))
    : [];

  return (
    <div className="max-w-3xl">
      <RequestDetail request={result.data} currentUserId={session.user.id} reassignUsers={reassignUsers} />
    </div>
  );
}
