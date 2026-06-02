import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { PermissionsProvider } from "@/components/providers/permissions-provider";
import { getMyPermissions } from "@/lib/rbac";
import { auth } from "@/lib/auth/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getOrgBranding } from "@/lib/get-org-branding";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [hdrs, cookieStore] = await Promise.all([headers(), cookies()]);
  const session = await auth.api.getSession({ headers: hdrs });

  // Force password change check — before any other work
  if (session?.user) {
    const [userRow] = await db
      .select({ mustChangePassword: users.mustChangePassword })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);
    if (userRow?.mustChangePassword) {
      redirect("/change-password");
    }
  }

  const sessionToken = cookieStore.get("better-auth.session_token")?.value;
  const [permissions, branding] = await Promise.all([
    getMyPermissions(),
    getOrgBranding(sessionToken),
  ]);

  return (
    <PermissionsProvider permissions={permissions}>
      <div className="flex h-screen overflow-hidden bg-background">
        <Sidebar orgName={branding?.name ?? null} orgLogoUrl={branding?.logoUrl ?? null} />
        <div className="flex flex-1 flex-col overflow-hidden">
          <Header />
          <main className="flex-1 overflow-auto p-6">{children}</main>
        </div>
      </div>
    </PermissionsProvider>
  );
}
