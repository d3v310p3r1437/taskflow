import { guard, requireAnyPermission } from "@/lib/rbac";

/**
 * QUIZ-010: this segment has a loading.tsx, so a redirect thrown by the page happens mid-stream
 * (HTTP 200 + client-side redirect / error boundary). Checking here, outside that Suspense
 * boundary, makes a denied user get a real redirect to /forbidden. The page keeps its own check.
 */
export default async function MeetingDashboardLayout({ children }: { children: React.ReactNode }) {
  await guard(requireAnyPermission(["meeting:manage", "meeting:evaluate"]));
  return children;
}
