import { guard, requireAnyPermission } from "@/lib/rbac";

/**
 * RM-15 / D-51: this segment has a loading.tsx, so a redirect thrown by the page would happen
 * mid-stream (HTTP 200). Checking here, outside that Suspense boundary, gives a denied user a real
 * redirect to /forbidden. Keys = the union of the page's visible tabs; the page keeps its own checks.
 */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guard(requireAnyPermission(["hr:read", "hr:read:unit", "children:read", "children:read:unit", "hr:write"]));
  return children;
}
