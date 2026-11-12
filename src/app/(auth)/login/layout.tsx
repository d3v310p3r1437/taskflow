import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getActiveSession } from "@/lib/rbac";

// Already signed in (a live, active session — not just a cookie) → straight to the app.
// The proxy can't decide this: a revoked or deactivated session leaves its cookie behind,
// and bouncing on cookie presence alone caused a /login ⇄ /dashboard redirect loop.
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  if (await getActiveSession(await headers(), { allowPendingPasswordChange: true })) redirect("/dashboard");
  return children;
}
