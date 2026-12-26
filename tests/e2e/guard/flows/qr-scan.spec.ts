import fs from "node:fs";
import { chromium, expect, test, type Browser } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import QRCode from "qrcode";
import { currentWindow, qrToken } from "../../../../src/lib/attendance/qr-token";
import { cleanSideEffects, connect, openAs, orgAId, runStart, type Sql } from "./_db";

// PWA stage 4: the in-app QR reader. The browser's fake camera plays a video of a real QR code.
test.describe.configure({ mode: "serial" });
const PHONE = { width: 360, height: 740 };
let sql: Sql, since: Date, org = "", empId = "", secret = "", hadSettings = false;

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  org = await orgAId(sql);
  [{ id: empId }] = await sql`select id from users where email = 'emp1.a@test.local'`;
  hadSettings = (await sql`select 1 from attendance_settings where organization_id = ${org}`).length > 0;
  await sql`insert into attendance_settings (organization_id, qr_secret) values (${org}, 'e2e-scan-secret') on conflict (organization_id) do nothing`;
  await sql`update attendance_settings set method_qr = true where organization_id = ${org}`;
  [{ qr_secret: secret }] = await sql`select qr_secret from attendance_settings where organization_id = ${org}`;
  await sql`delete from attendance_punches where user_id = ${empId}`;
});
test.afterAll(async () => {
  await sql`delete from attendance_punches where user_id = ${empId}`;
  if (!hadSettings) await sql`delete from attendance_settings where organization_id = ${org}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

/** A grey 640×480 video (Y4M) with the code in the middle. */
function qrVideo(text: string, file: string) {
  const W = 640, H = 480, { modules } = QRCode.create(text), px = Math.floor(400 / (modules.size + 8)), side = px * (modules.size + 8);
  const y = Buffer.alloc(W * H, 120), x0 = (W - side) >> 1, y0 = (H - side) >> 1;
  for (let r = 0; r < side; r++) for (let c = 0; c < side; c++) {
    const mr = Math.floor(r / px) - 4, mc = Math.floor(c / px) - 4;
    const dark = mr >= 0 && mc >= 0 && mr < modules.size && mc < modules.size && modules.get(mr, mc);
    y[(y0 + r) * W + x0 + c] = dark ? 16 : 235;
  }
  const frame = Buffer.concat([Buffer.from("FRAME\n"), y, Buffer.alloc((W * H) / 2, 128)]);
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`), frame, frame]));
}
const withCamera = (file: string): Promise<Browser> =>
  chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${file}`] });

test("＋ → Ирц уншуулах: үүдний QR-ыг уншаад цаг бүртгэнэ", async ({}, info) => {
  const file = info.outputPath("door.y4m");
  // The address in the code is another server's: only its values are used
  qrVideo(`http://192.168.0.154:3000/attendance/qr?o=${org}&t=${qrToken(secret, org, currentWindow(new Date()))}`, file);
  const browser = await withCamera(file);
  const { page } = await openAs(browser, "emp1.a");
  await page.setViewportSize(PHONE);
  await page.goto("/attendance");
  await expect(page.getByTestId("attendance-card").getByRole("link", { name: "QR уншуулах" })).toBeVisible();
  await page.getByTestId("mobile-tab-bar").getByRole("button", { name: "Шинэ хүсэлт, мэдээлэл" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Ирц уншуулах" }).click();
  await expect(page.getByTestId("qr-result")).toContainText(/Бүртгэгдлээ \d{2}:\d{2}/, { timeout: 15_000 });
  expect(new URL(page.url()).host).toBe(new URL(info.project.use.baseURL!).host);
  expect((await sql`select source from attendance_punches where user_id = ${empId}`).map((r) => r.source)).toEqual(["qr"]);
  await browser.close();
});

test("өөр QR код бүртгэхгүй, тайлбарлана", async ({}, info) => {
  await sql`delete from attendance_punches where user_id = ${empId}`;
  const file = info.outputPath("other.y4m");
  qrVideo("https://example.com/menu", file);
  const browser = await withCamera(file);
  const { page } = await openAs(browser, "emp1.a");
  await page.setViewportSize(PHONE);
  await page.goto("/attendance/scan");
  await expect(page.getByRole("status").filter({ hasText: "ирцийн QR код биш" })).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/attendance\/scan$/);
  const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  // Leaving the page switches the camera off
  await page.evaluate(() => { (window as unknown as { cam: MediaStream }).cam = document.querySelector("video")!.srcObject as MediaStream; });
  await page.getByTestId("mobile-tab-bar").getByRole("link", { name: "Нүүр" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(await page.evaluate(() => (window as unknown as { cam: MediaStream }).cam.getTracks().map((t) => t.readyState))).toEqual(["ended"]);
  expect(await sql`select 1 from attendance_punches where user_id = ${empId}`).toHaveLength(0);
  await browser.close();
});

test("камергүй хаяг (http), татгалзсан зөвшөөрөл, унтраасан QR", async ({ browser }) => {
  const http = await openAs(browser, "emp1.a");
  await http.page.setViewportSize(PHONE);
  await http.page.addInitScript(() => Object.defineProperty(navigator, "mediaDevices", { value: undefined }));
  await http.page.goto("/attendance");
  await http.page.getByTestId("mobile-tab-bar").getByRole("button", { name: "Шинэ хүсэлт, мэдээлэл" }).click();
  await expect(http.page.getByRole("dialog").getByRole("link", { name: "Ирц засуулах" })).toBeVisible();
  await expect(http.page.getByRole("link", { name: /уншуулах/ })).toHaveCount(0);
  await http.page.goto("/attendance/scan");
  await expect(http.page.getByRole("main").getByRole("alert")).toContainText("HTTPS");
  await http.ctx.close();

  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError")); });
  await page.goto("/attendance/scan");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("зөвшөөрөл өгөөгүй");
  await expect(page.getByRole("button", { name: "Дахин оролдох" })).toBeVisible();
  await sql`update attendance_settings set method_qr = false where organization_id = ${org}`;
  await page.goto("/attendance/scan");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("QR бүртгэл идэвхгүй");
  await sql`update attendance_settings set method_qr = true where organization_id = ${org}`;
  await ctx.close();
});
