import fs from "node:fs";
import vm from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Runs the real public/sw.js with a stand-in for the browser's service worker scope. */
type Client = { focus: () => Promise<void>; navigate: (url: string) => Promise<void> };
const handlers: Record<string, (e: unknown) => void> = {};
const showNotification = vi.fn(async () => {}), openWindow = vi.fn(async () => {}), setAppBadge = vi.fn(async () => {});
let clients: Client[] = [];
vm.runInNewContext(fs.readFileSync("public/sw.js", "utf8"), {
  caches: {}, fetch: () => {}, Request: class {}, Response: { error: () => {} },
  self: {
    addEventListener: (type: string, fn: (e: unknown) => void) => { handlers[type] = fn; },
    registration: { showNotification }, navigator: { setAppBadge }, clients: { matchAll: async () => clients, openWindow },
  },
});
const fire = async (type: string, event: object) => {
  let work: unknown;
  handlers[type]({ ...event, waitUntil: (p: unknown) => { work = p; } });
  await work;
};
const push = (data: unknown) => fire("push", { data: { json: () => (typeof data === "string" ? JSON.parse(data) : data) } });
const click = (link: unknown) => { const close = vi.fn(); return fire("notificationclick", { notification: { close, data: { link } } }).then(() => expect(close).toHaveBeenCalled()); };

beforeEach(() => { vi.clearAllMocks(); clients = []; });

describe("service worker: push", () => {
  it("shows the title only, one message per page, and the unread count on the icon", async () => {
    await push({ title: "Шинэ даалгавар", link: "/tasks/1", unread: 3, body: "нууц" });
    expect(showNotification).toHaveBeenCalledWith("Шинэ даалгавар", expect.objectContaining({ tag: "/tasks/1", renotify: true, data: { link: "/tasks/1" } }));
    expect(JSON.stringify(showNotification.mock.calls)).not.toContain("нууц");
    expect(setAppBadge).toHaveBeenCalledWith(3);
  });

  it("always shows something, and never keeps a link outside this site", async () => {
    await push("not json");
    for (const link of ["//evil.example/x", "https://evil.example", "/\\evil.example", 5, undefined]) await push({ title: "x", link });
    const calls = showNotification.mock.calls as unknown as [string, { data: { link: string } }][];
    expect(calls[0][0]).toBe("Шинэ мэдэгдэл");
    expect(calls).toHaveLength(6);
    for (const [, o] of calls) expect(o.data.link).toBe("/notifications");
  });

  it("a tap opens the page in the running app, or starts it", async () => {
    await click("/tasks/1");
    expect(openWindow).toHaveBeenCalledWith("/tasks/1");
    const app = { focus: vi.fn(async () => {}), navigate: vi.fn(async () => {}) };
    clients = [app];
    await click("/trips/2");
    expect(app.navigate).toHaveBeenCalledWith("/trips/2");
    expect(openWindow).toHaveBeenCalledTimes(1);
    app.navigate.mockRejectedValueOnce(new Error("closing"));
    await click("/trips/3");
    expect(openWindow).toHaveBeenLastCalledWith("/trips/3");
  });
});
