// Builds docs/improvement/KNOWN_BUGS.md: audit finding id → tests pinning it as a known bug.
// Source of truth = test names "[known-bug <ID>] ..." from the vitest JSON report (+ Playwright list for e2e),
// so ids built dynamically in loops are included.
import fs from "node:fs";
import { execSync } from "node:child_process";

const rows = [];
const nameRe = /\[known-bug ([A-Z0-9-]+)\]\s*(.*)$/;

const vt = JSON.parse(execSync("npx vitest run --reporter=json", { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }));
for (const file of vt.testResults) {
  const loc = file.name.replace(/\\/g, "/").replace(/^.*?\/(src|tests)\//, "$1/");
  for (const t of file.assertionResults) {
    const m = nameRe.exec(t.title);
    if (m && m[1] !== "SELF-TEST") rows.push({ id: m[1], title: m[2], loc, kind: "unit" });
  }
}

try {
  const pw = execSync("npx playwright test --project=guard --list --reporter=list", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  for (const line of pw.split("\n")) {
    const m = nameRe.exec(line);
    if (m) rows.push({ id: m[1], title: m[2].trim(), loc: (line.match(/(tests\/[^:\s]+|guard\/[^:\s]+)/) ?? [""])[0], kind: "e2e" });
  }
} catch { /* no guard e2e yet */ }

rows.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }) || a.loc.localeCompare(b.loc));
const ids = new Set(rows.map((r) => r.id));
const out = [
  "# Мэдэгдэж буй алдааны тестүүд",
  "",
  "Автоматаар үүсгэсэн: `node docs/improvement/tools/known-bugs.mjs`. Засвар хийгдэхэд тест улаан болно → жирийн тест болгож шилжүүлээд энэ файлыг дахин үүсгэнэ.",
  "",
  `Нийт: ${rows.length} тест, ${ids.size} олдвор.`,
  "",
  "| ID | Төрөл | Тест | Файл |",
  "|---|---|---|---|",
  ...rows.map((r) => `| ${r.id} | ${r.kind} | ${r.title.replace(/\|/g, "\\|")} | \`${r.loc}\` |`),
  "",
];
fs.writeFileSync("docs/improvement/KNOWN_BUGS.md", out.join("\n"));
console.log(`${rows.length} tests, ${ids.size} ids`);
