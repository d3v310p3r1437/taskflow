import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { installStateOf } from "./install";
import { isOutdated } from "./version";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; K) Chrome/140 Mobile Safari/537.36", IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1", MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1";
const at = (o: Partial<Parameters<typeof installStateOf>[0]>) => installStateOf({ userAgent: ANDROID, touchPoints: 5, standalone: false, secure: true, canPrompt: false, ...o });

describe("PWA", () => {
  it("who is offered the installation", () => {
    expect([at({ canPrompt: true }), at({}), at({ userAgent: IPHONE }), at({ userAgent: MAC })]).toEqual(["ready", "android", "ios", "ios"]);
    expect([at({ userAgent: MAC, touchPoints: 0 }), at({ standalone: true, canPrompt: true }), at({ secure: false }), at({ secure: false, userAgent: IPHONE })]).toEqual(["none", "none", "none", "none"]);
  });

  it("a new version is announced only on a clear answer", async () => {
    const answer = (body: unknown, init: ResponseInit = {}) => (async () => new Response(typeof body === "string" ? body : JSON.stringify(body), init)) as typeof fetch;
    expect(await isOutdated(answer({ build: "b" }), "a")).toBe(true);
    expect(await isOutdated(answer({ build: "a" }), "a")).toBe(false);
    expect(await isOutdated(answer("<html>login"), "a")).toBe(false);
    expect(await isOutdated(answer({ build: "b" }, { status: 502 }), "a")).toBe(false);
    expect(await isOutdated((async () => { throw new TypeError("offline"); }) as typeof fetch, "a")).toBe(false);
  });

  it("every file the manifest names exists", () => {
    const m = JSON.parse(fs.readFileSync("public/manifest.webmanifest", "utf8")) as { icons: { src: string }[] };
    for (const f of [...m.icons.map((i) => i.src), "/icons/apple-touch-icon.png", "/sw.js", "/offline.html"]) expect(fs.existsSync(`public${f}`), f).toBe(true);
  });

  it("the service worker stores the offline page and nothing else", () => {
    const sw = fs.readFileSync("public/sw.js", "utf8");
    expect(sw).not.toMatch(/\.put\(|addAll/);
    expect(sw.match(/\.add\(/g)).toHaveLength(1);
  });
});
