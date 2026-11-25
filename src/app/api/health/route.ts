import { sql } from "drizzle-orm";
import { dbSystem } from "@/db";
import { log } from "@/lib/log";

// OPS-003 / D-43: liveness + DB readiness for the Docker healthcheck. Public (no session),
// reveals nothing but up/down. dbSystem: a constant `select 1`, no organization data.
export const dynamic = "force-dynamic";

const DB_TIMEOUT_MS = 3_000;

export async function GET() {
  try {
    await Promise.race([
      dbSystem.execute(sql`select 1`),
      new Promise((_, reject) => setTimeout(() => reject(new Error("db timeout")), DB_TIMEOUT_MS)),
    ]);
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    log.error("health_db_failed", undefined, err);
    return Response.json({ status: "error" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
