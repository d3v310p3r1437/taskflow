import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { PermissionsProvider } from "@/components/providers/permissions-provider";
import { getMyPermissions } from "@/lib/rbac";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const permissions = await getMyPermissions();

  return (
    <PermissionsProvider permissions={permissions}>
      <div className="flex h-screen overflow-hidden bg-background">
        <Sidebar />
        <div className="flex flex-1 flex-col overflow-hidden">
          <Header />
          <main className="flex-1 overflow-auto p-6">{children}</main>
        </div>
      </div>
    </PermissionsProvider>
  );
}
