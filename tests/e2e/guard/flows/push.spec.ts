import { test, expect, type Page } from "@playwright/test";
import { asUser } from "../fixtures";
import { connect } from "./_db";

// PWA stage 3. The browser side of the push service is replaced (a test browser cannot register with Google);
// what the phone shows is checked by handing a message to the real service worker.
const sql = connect();
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e-push-probe";
const rows = () => sql`select u.email, p.session_id from push_subscriptions p join users u on u.id = p.user_id where p.endpoint = ${ENDPOINT}`;
const fakePush = (page: Page) => page.addInitScript((endpoint) => {
  let on = localStorage.getItem("fake-sub") === "1", key: ArrayBuffer | null = null;
  const sub = () => ({ endpoint, options: { applicationServerKey: key }, toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } }),
    unsubscribe: async () => { on = false; localStorage.removeItem("fake-sub"); return true; } });
  Object.defineProperty(Notification, "permission", { get: () => localStorage.getItem("fake-perm") ?? "default" });
  Notification.requestPermission = async () => { localStorage.setItem("fake-perm", "granted"); return "granted"; };
  PushManager.prototype.getSubscription = async () => (on ? sub() : null) as never;
  PushManager.prototype.subscribe = async (o) => { on = true; key = (o!.applicationServerKey as Uint8Array).slice().buffer; localStorage.setItem("fake-sub", "1"); return sub() as never; };
}, ENDPOINT);

test.beforeEach(async () => { await sql`delete from push_subscriptions where endpoint = ${ENDPOINT}`; });
test.afterAll(async () => {
  await sql`delete from push_subscriptions where endpoint = ${ENDPOINT}`;
  await sql`delete from push_preferences where user_id in (select id from users where email like 'emp1.a@%')`;
  await sql.end();
});

test("мэдэгдэл асаах, төрөл ба амрах цаг хадгалах, унтраах", async ({ browser }) => {
  const ctx = await asUser(browser, "emp1.a");
  const page = await ctx.newPage();
  await fakePush(page);
  await page.goto("/notifications");
  await page.getByRole("link", { name: "Утасны мэдэгдэл" }).click();
  await page.getByRole("button", { name: "Мэдэгдэл асаах" }).click();
  await expect(page.getByRole("button", { name: "Туршиж үзэх" })).toBeVisible();
  expect(await rows()).toHaveLength(1);

  const chat = page.getByRole("switch", { name: /^Чат/ });
  await chat.uncheck({ force: true });
  await expect(chat).toBeEnabled();
  await page.getByLabel("Эхлэх").selectOption("21");
  await expect(page.getByLabel("Эхлэх")).toBeEnabled();
  await page.reload();
  await expect(chat).not.toBeChecked();
  await expect(page.getByLabel("Эхлэх")).toHaveValue("21");
  await expect(page.getByLabel("Дуусах")).toHaveValue("7");

  // the start of the app reports the browser again (the row was lost, e.g. after a new sign-in)
  await sql`delete from push_subscriptions where endpoint = ${ENDPOINT}`;
  await page.reload();
  await expect.poll(async () => (await rows()).length).toBe(1);

  await page.getByRole("button", { name: "Унтраах", exact: true }).click();
  await expect(page.getByRole("button", { name: "Мэдэгдэл асаах" })).toBeVisible();
  expect(await rows()).toHaveLength(0);
  await ctx.close();
});

test("нэг browser-т өөр хүн нэвтэрч асаавал зөвхөн түүнд ирнэ", async ({ browser }) => {
  for (const who of ["emp1.a", "emp1.b"]) {
    const ctx = await asUser(browser, who);
    const page = await ctx.newPage();
    await fakePush(page);
    await page.goto("/notifications/settings");
    await page.getByRole("button", { name: "Мэдэгдэл асаах" }).click();
    await expect(page.getByRole("button", { name: "Унтраах", exact: true })).toBeVisible();
    await ctx.close();
  }
  const left = await rows();
  expect(left).toHaveLength(1);
  expect(left[0].email).toMatch(/^emp1\.b@/);
});

test("ирсэн мэдэгдэл: зөвхөн гарчиг, нэг хуудасных нэгдэнэ, гадны холбоосыг авахгүй", async ({ browser }) => {
  const ctx = await asUser(browser, "emp1.a");
  await ctx.grantPermissions(["notifications"]);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  let registrationId = "";
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { registrationId = e.registrations[0]?.registrationId ?? registrationId; });
  await cdp.send("ServiceWorker.enable");
  await page.goto("/notifications");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => registrationId).not.toBe("");
  const deliver = (data: unknown) => cdp.send("ServiceWorker.deliverPushMessage", { origin: new URL(page.url()).origin, registrationId, data: typeof data === "string" ? data : JSON.stringify(data) });
  const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body, (n.data as { link: string }).link]).sort());
  await deliver({ title: "Шинэ даалгавар", link: "/tasks/1", unread: 3 });
  await deliver({ title: "Даалгавар буцаагдлаа", link: "/tasks/1", unread: 4 });
  await deliver({ title: "Гадны", link: "//evil.example/x" });
  await expect.poll(shown).toEqual([["Гадны", "", "/notifications"], ["Даалгавар буцаагдлаа", "", "/tasks/1"]]);
  await ctx.close();
});

test("санал болгох карт зөвхөн суулгасан апп-ын нүүрт гарч, хаавал дахин гарахгүй", async ({ browser }) => {
  const ctx = await asUser(browser, "emp1.a");
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await fakePush(page);
  const card = page.getByTestId("push-card");
  await page.goto("/dashboard");
  await expect(page.getByTestId("my-inbox")).toBeVisible();
  await expect(card).toHaveCount(0); // a browser tab
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q.includes("display-mode: standalone") ? Object.assign(Object.create(EventTarget.prototype), { matches: true, media: q }) : real(q));
  });
  await page.reload();
  await expect(card.getByRole("link")).toHaveAttribute("href", "/notifications/settings");
  await card.getByRole("button").click();
  await page.reload();
  await expect(page.getByTestId("my-inbox")).toBeVisible();
  await expect(card).toHaveCount(0);
  await ctx.close();
});
