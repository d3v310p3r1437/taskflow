import { guard, requirePermission } from "@/lib/rbac";

export default async function KioskLayout({ children }: { children: React.ReactNode }) {
  await guard(requirePermission("attendance:kiosk"));
  return <>{children}</>;
}
