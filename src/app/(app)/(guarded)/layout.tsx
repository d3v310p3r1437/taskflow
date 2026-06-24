import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { getMyPermissions } from "@/lib/rbac";
import { isManagementUser, getProfileStatus } from "@/lib/leave-guard";

export default async function GuardedLayout({ children }: { children: React.ReactNode }) {
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  if (!session?.user?.id) redirect("/login");

  const profileStatus = await getProfileStatus(session.user.id);
  if (profileStatus === "on_leave") {
    const permissions = await getMyPermissions();
    if (!isManagementUser(permissions)) {
      redirect("/my-profile");
    }
  }

  return <>{children}</>;
}
