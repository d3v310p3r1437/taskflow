import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { db } from "@/db";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { getMyPermissions } from "@/lib/rbac";
import { isManagementUser } from "@/lib/leave-guard";

export default async function GuardedLayout({ children }: { children: React.ReactNode }) {
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs });
  if (!session?.user?.id) return <>{children}</>;

  const [profile] = await db
    .select({ profileStatus: employeeProfiles.profileStatus })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.userId, session.user.id))
    .limit(1);

  if (profile?.profileStatus === "on_leave") {
    const permissions = await getMyPermissions();
    if (!isManagementUser(permissions)) {
      redirect("/my-profile");
    }
  }

  return <>{children}</>;
}
