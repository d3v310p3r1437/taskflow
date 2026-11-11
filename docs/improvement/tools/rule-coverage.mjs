// Builds docs/improvement/RULE_COVERAGE.md from phase2/coverage-U*.md:
// one row per Q-01…Q-61 (status per group), then every finding row grouped by status.
import fs from "node:fs";

const DIR = "docs/improvement/phase2";
const files = fs.readdirSync(DIR).filter((f) => /^coverage-U\d\.md$/.test(f)).sort();
const rows = [];
for (const f of files) {
  const group = f.match(/U\d/)[0];
  for (const line of fs.readFileSync(`${DIR}/${f}`, "utf8").split(/\r?\n/)) {
    if (!line.startsWith("| ") || /^\|\s*Q\/олдвор|^\|---/.test(line)) continue;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    if (cells.length < 4) continue;
    const [id, rule, test, status] = cells;
    rows.push({ group, id, rule, test, status });
  }
}

const kind = (s) => {
  if (/^pass/i.test(s)) return "pass";
  if (/^known-bug/i.test(s)) return "known-bug";
  if (/^e2e/i.test(s)) return "e2e";
  if (/^гар(?!гаа)/.test(s)) return "гар";
  if (/^хэрэгжээгүй/.test(s)) return "хэрэгжээгүй";
  return "гаргаагүй";
};

const qIds = Array.from({ length: 61 }, (_, i) => `Q-${String(i + 1).padStart(2, "0")}`);
const byQ = new Map(qIds.map((q) => [q, []]));
for (const r of rows) for (const q of r.id.match(/Q-\d{2}/g) ?? []) byQ.get(q)?.push(r);

const count = (list) => list.reduce((a, r) => ((a[kind(r.status)] = (a[kind(r.status)] ?? 0) + 1), a), {});
const totals = count(rows);
const uncovered = qIds.filter((q) => byQ.get(q).length === 0);

const out = [
  "# Бизнесийн дүрмийн тестийн хамралт (2-р үе шат)",
  "",
  "Автоматаар үүсгэсэн: `node docs/improvement/tools/rule-coverage.mjs` (эх: `phase2/coverage-U1…U4.md`). Мэдэгдэж буй алдааны тестүүд: `KNOWN_BUGS.md`.",
  "",
  `Нийт ${rows.length} мөр: ` + Object.entries(totals).map(([k, v]) => `${k} ${v}`).join(", ") + ".",
  `Q-01…Q-61-ээс coverage мөргүй: ${uncovered.length ? uncovered.join(", ") : "байхгүй"}.`,
  "",
  "Төлөв: **pass** — одоогийн код батлагдсан дүрмийг хангаж, тестээр бэхлэгдсэн; **known-bug** — дүрмийг зөрчиж буйг `it.fails`-ээр бэхэлсэн; **e2e/гар** — unit-аар боломжгүй; **хэрэгжээгүй** — батлагдсан шинэ боломж (4-р үе шат); **гаргаагүй** — логик DB/SQL/UI-д шигтгэгдсэн, шалтгааныг тайлбарласан.",
  "",
  "## Q-01…Q-61",
  "",
  "| Q | Бүлэг: төлөв |",
  "|---|---|",
  ...qIds.map((q) => {
    const list = byQ.get(q);
    return `| ${q} | ${list.length ? list.map((r) => `${r.group}: ${kind(r.status)}${/known-bug/.test(r.status) ? ` (${r.status.replace(/^known-bug\s*/i, "")})` : ""}`).join("; ") : "—"} |`;
  }),
  "",
  "## Бүх мөр",
  "",
  "| Бүлэг | Q/олдвор | Дүрэм | Тест | Төлөв |",
  "|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.group} | ${r.id} | ${r.rule} | ${r.test} | ${r.status} |`),
  "",
];
fs.writeFileSync("docs/improvement/RULE_COVERAGE.md", out.join("\n"));
console.log(`${rows.length} rows`, totals, "uncovered Q:", uncovered.join(",") || "none");
