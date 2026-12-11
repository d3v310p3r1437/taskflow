import fs from "node:fs";
import path from "node:path";
import { test, type Browser, type Page } from "@playwright/test";
import { pageRoutes, resolveDynamic, settleContext } from "../helpers";

export const AUTH_DIR = "test-results/.auth";
export const ROLES_A = ["admin", "hr", "manager", "emp1", "quiz"] as const; // former.a is inactive: see auth.spec.ts
export const ROLES_B = ["admin", "hr", "emp1"] as const;
export const ALL_USERS = [...ROLES_A.map((r) => `${r}.a`), ...ROLES_B.map((r) => `${r}.b`)];

export const statePath = (user: string) => path.join(AUTH_DIR, `${user}.json`);

/** Browser context already signed in as `<role>.<org>` (state written by auth.setup.ts). */
export async function asUser(browser: Browser, user: string) {
  return settleContext(await browser.newContext({ storageState: statePath(user), viewport: { width: 1440, height: 900 } }));
}

/**
 * Mark the current test as pinning a known bug (audit id): the body asserts CORRECT behaviour and is
 * expected to fail until the bug is fixed. Title must carry "[known-bug <ID>]" for KNOWN_BUGS.md.
 */
export function knownBugE2E(id: string) {
  test.info().annotations.push({ type: "known-bug", description: id });
  test.fail();
}

/** Template route → concrete URL for org A (dynamic ids resolved from the seeded dev DB). */
export async function routeMap(): Promise<Map<string, string>> {
  const templates = pageRoutes().filter((r) => r !== "/login");
  const { resolved, skipped } = await resolveDynamic(templates);
  const skip = new Set(skipped);
  const out = new Map<string, string>();
  let i = 0;
  for (const t of templates) if (!skip.has(t)) out.set(t, resolved[i++]);
  return out;
}

export type AccessClass = "ok" | "forbidden" | "noRole" | "notFound" | "redirect" | "5xx" | "error";

/** Classify one page visit; a navigation error is retried once (dev-server hiccups). */
export async function classify(page: Page, url: string): Promise<AccessClass> {
  const first = await classifyOnce(page, url);
  return first === "error" ? classifyOnce(page, url) : first;
}

/**
 * Template routes rendered with a loading.tsx boundary. A redirect("/forbidden") thrown while
 * streaming is applied client-side after "load", so these get a short wait for the URL to change.
 */
const STREAMING_ROUTES = new Set(
  pageRoutes().filter((r) =>
    ["loading.tsx", "(index)/loading.tsx"].some((f) => fs.existsSync(path.join("src/app/(app)/(guarded)", r, f))),
  ),
);

async function classifyOnce(page: Page, url: string): Promise<AccessClass> {
  try {
    const res = await page.goto(url, { waitUntil: "load" });
    if (STREAMING_ROUTES.has(url)) {
      await page.waitForURL((u) => u.pathname !== url, { timeout: 3000 }).catch(() => {});
    }
    const status = res?.status() ?? 0;
    const final = new URL(page.url()).pathname;
    const body = await page.locator("body").innerText({ timeout: 5000 }).catch(() => "");
    if (status >= 500) return "5xx";
    if (/Дүр эрх оноогоогүй/.test(body.slice(0, 2000))) return "noRole";
    if (final.startsWith("/forbidden") || /Хандах эрхгүй/.test(body.slice(0, 2000))) return "forbidden";
    if (status === 404 || /404|олдсонгүй/i.test(body.slice(0, 400))) return "notFound";
    if (final !== url) return "redirect";
    return "ok";
  } catch {
    return "error";
  }
}

export const readJson = <T>(p: string, fallback: T): T => (fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, "utf8")) as T) : fallback);
