import { guard, requirePermission } from "@/lib/rbac";

export default async function AttendanceAdminLayout({ children }: { children: React.ReactNode }) {
  await guard(requirePermission("attendance:manage"));
  return <>{children}</>;
}
