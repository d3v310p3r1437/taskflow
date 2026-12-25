/** Set once per build in next.config.ts and inlined into both the server and the browser code. */
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";

/** The answer of /api/version; anything else (signed out, server restarting, offline) is "no news". */
export async function isOutdated(fetcher: typeof fetch = fetch, current: string = BUILD_ID): Promise<boolean> {
  try {
    const res = await fetcher("/api/version", { cache: "no-store" });
    if (!res.ok || res.redirected) return false;
    const { build } = (await res.json()) as { build?: unknown };
    return typeof build === "string" && build !== current;
  } catch {
    return false;
  }
}
