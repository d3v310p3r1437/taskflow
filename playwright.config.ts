import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";

// Reuse an already-installed Chromium when the exact build for this Playwright
// version is missing (avoids a browser download). Override with E2E_CHROMIUM.
function chromiumPath(): string | undefined {
  if (process.env.E2E_CHROMIUM) return process.env.E2E_CHROMIUM;
  const base = path.join(process.env.LOCALAPPDATA ?? "", "ms-playwright");
  if (!fs.existsSync(base)) return undefined;
  const dirs = fs.readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
  for (const d of dirs) {
    const exe = path.join(base, d, "chrome-win64", "chrome.exe");
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}

// Local isolated dev/test server only (see CLAUDE.md "Local dev (isolated)").
// Start it first:  npx next start -p 3001   (after npm run build)
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 10 * 60_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3001",
    locale: "mn-MN",
    timezoneId: "Asia/Ulaanbaatar",
    launchOptions: { executablePath: chromiumPath() },
  },
});
