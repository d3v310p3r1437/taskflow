import { guard, requireAnyPermission } from "@/lib/rbac";

export default async function AttendanceReportLayout({ children }: { children: React.ReactNode }) {
  await guard(requireAnyPermission(["attendance:manage", "attendance:manage:unit"]));
  return <>{children}</>;
}
