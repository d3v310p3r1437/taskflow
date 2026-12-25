import { BUILD_ID } from "@/lib/pwa/version";

/** The build that is serving now: open pages compare it with their own (UpdateNotice). Signed-in only (proxy). */
export const dynamic = "force-dynamic";
export const GET = () => Response.json({ build: BUILD_ID }, { headers: { "Cache-Control": "no-store" } });
