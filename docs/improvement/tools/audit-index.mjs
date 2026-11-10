// Builds docs/improvement/audit/INDEX.md from audit/sections/*.md:
// every "#### <ID> — <title>" with its "Ач холбогдол", "Ангилал", "Байршил", "Баталгаажуулалт".
// Usage: node docs/improvement/tools/audit-index.mjs
import fs from "node:fs";
import path from "node:path";

const dir = "docs/improvement/audit/sections";
const rows = [];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".md")).sort()) {
  const src = fs.readFileSync(path.join(dir, f), "utf8");
  const blocks = src.split(/^#### /m).slice(1);
  for (const b of blocks) {
    const head = b.split("\n")[0].trim();
    const m = head.match(/^([A-Z0-9]+-\d+[a-zб]?)\s*[—–-]\s*(.*)$/);
    if (!m) continue;
    const field = (name) => (b.match(new RegExp(`^- \\*?\\*?${name}\\*?\\*?:\\s*(.*)$`, "m"))?.[1] ?? "").trim();
    const sev = field("Ач холбогдол");
    rows.push({
      id: m[1], title: m[2].replace(/\|/g, "/"), group: f.replace(".md", ""),
      sev: /Ноцтой/.test(sev) ? "Ноцтой" : /Дунд/.test(sev) ? "Дунд" : /Бага/.test(sev) ? "Бага" : "?",
      cat: field("Ангилал").split(/[ (]/)[0],
      loc: field("Байршил").replace(/\|/g, "/").slice(0, 90),
      ver: /Шалгах боломжгүй/.test(field("Баталгаажуулалт")) ? "Шалгах боломжгүй" : /баталгаажсан/i.test(field("Баталгаажуулалт")) ? "Кодоор" : field("Баталгаажуулалт").slice(0, 30),
    });
  }
}
const order = { "Ноцтой": 0, "Дунд": 1, "Бага": 2, "?": 3 };
rows.sort((a, b) => order[a.sev] - order[b.sev] || a.id.localeCompare(b.id, "en", { numeric: true }));
const count = (fn) => rows.filter(fn).length;
const prefixes = [...new Set(rows.map((r) => r.id.split("-")[0]))];
let md = `# Аудитын олдворын индекс (автомат — \`tools/audit-index.mjs\`)\n\nЭх: \`audit/sections/*.md\` (дэлгэрэнгүй, нотолгоо, санал тэнд). Нийт **${rows.length}** (#### гарчигтай) олдвор; модулийн "Бага (товч)" жагсаалтууд энд ороогүй.\n\n`;
md += `| Модуль | Ноцтой | Дунд | Бага | ? |\n|---|---|---|---|---|\n`;
for (const p of prefixes) md += `| ${p} | ${count((r) => r.id.startsWith(p + "-") && r.sev === "Ноцтой")} | ${count((r) => r.id.startsWith(p + "-") && r.sev === "Дунд")} | ${count((r) => r.id.startsWith(p + "-") && r.sev === "Бага")} | ${count((r) => r.id.startsWith(p + "-") && r.sev === "?")} |\n`;
md += `| **Нийт** | **${count((r) => r.sev === "Ноцтой")}** | **${count((r) => r.sev === "Дунд")}** | **${count((r) => r.sev === "Бага")}** | ${count((r) => r.sev === "?")} |\n\n`;
md += `| ID | Ач холбогдол | Ангилал | Гарчиг | Байршил | Баталгаажуулалт | Хэсэг |\n|---|---|---|---|---|---|---|\n`;
for (const r of rows) md += `| ${r.id} | ${r.sev} | ${r.cat} | ${r.title} | ${r.loc} | ${r.ver} | ${r.group} |\n`;
fs.writeFileSync("docs/improvement/audit/INDEX.md", md);
console.log("findings", rows.length, "Ноцтой", count((r) => r.sev === "Ноцтой"), "Дунд", count((r) => r.sev === "Дунд"), "Бага", count((r) => r.sev === "Бага"), "?", count((r) => r.sev === "?"));
