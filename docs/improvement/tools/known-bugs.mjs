// Builds docs/improvement/KNOWN_BUGS.md: audit finding id → tests pinning it as a known bug.
// Unit: knownBug("ID", ...)   e2e: knownBugE2E("ID", ...)   static: knownViolation("ID", ...)
import fs from "node:fs";
import path from "node:path";

const roots = ["src", "tests"];
const re = /\bknown(?:Bug|BugE2E|Violation)\(\s*["'`]([A-Z0-9-]+)["'`]\s*,\s*["'`]([^"'`]*)/g;
const rows = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules") walk(p); continue; }
    if (!/\.(test|spec)\.ts$/.test(e.name)) continue;
    const src = fs.readFileSync(p, "utf8");
    for (const m of src.matchAll(re)) {
      const line = src.slice(0, m.index).split("\n").length;
      if (m[1] !== "SELF-TEST") rows.push({ id: m[1], title: m[2], loc: `${p.split(path.sep).join("/")}:${line}` });
    }
  }
};
roots.forEach(walk);
rows.sort((a, b) => a.id.localeCompare(b.id) || a.loc.localeCompare(b.loc));
const ids = new Set(rows.map((r) => r.id));
const out = [
  "# Мэдэгдэж буй алдааны тестүүд",
  "",
  "Автоматаар үүсгэсэн: `node docs/improvement/tools/known-bugs.mjs`. Засвар хийгдэхэд тест улаан болно → жирийн тест болгож шилжүүлээд энд дахин үүсгэнэ.",
  "",
  `Нийт: ${rows.length} тест, ${ids.size} олдвор.`,
  "",
  "| ID | Тест | Байршил |",
  "|---|---|---|",
  ...rows.map((r) => `| ${r.id} | ${r.title.replace(/\|/g, "\|")} | \`${r.loc}\` |`),
  "",
];
fs.writeFileSync("docs/improvement/KNOWN_BUGS.md", out.join("\n"));
console.log(`${rows.length} tests, ${ids.size} ids`);
