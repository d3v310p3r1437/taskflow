// Merges audit/verify/out-*.md verdicts with audit/INDEX.md into audit/VERIFICATION.md.
// Final severity = verifier's suggestion, except IDs in KEEP (coordinator disagrees; reported to user).
// Usage: node docs/improvement/tools/verify-merge.mjs
import fs from "node:fs";

const KEEP = { "SEC-001": "Ноцтой", "LEAVE-001": "Ноцтой", "LEAVE-002": "Ноцтой", "MEET-003": "Ноцтой" };
const dir = "docs/improvement/audit/verify";
const verdict = {};
for (const f of fs.readdirSync(dir).filter((x) => /^out-.*\.md$/.test(x))) {
  for (const l of fs.readFileSync(`${dir}/${f}`, "utf8").split("\n")) {
    const c = l.split("|").map((x) => x.trim());
    if (!/^[A-Z0-9]+-\d+/.test(c[1] ?? "")) continue;
    const v = /Худал/.test(c[2]) ? "Худал дохио" : /Тодорхойгүй/.test(c[2]) ? "Тодорхойгүй" : /Хэсэгчлэн/.test(c[2]) ? "Хэсэгчлэн" : /Баталгаажсан/.test(c[2]) ? "Баталгаажсан" : c[2];
    const sev = (c[3].match(/(Ноцтой|Дунд|Бага)(?!.*(Ноцтой|Дунд|Бага))/)?.[1]) ?? "";
    verdict[c[1]] = { v, sev, note: (c[4] ?? "").slice(0, 160) };
  }
}
const base = fs.readFileSync("docs/improvement/audit/INDEX.md", "utf8").split("\n")
  .filter((l) => /^\| [A-Z0-9]+-\d+/.test(l)).map((l) => l.split("|").map((x) => x.trim()));
const extraIds = Object.keys(verdict).filter((id) => /^(SEC|UI)-/.test(id));
const rows = base.map((c) => ({ id: c[1], orig: c[2], title: c[4], group: c[7] }))
  .concat(extraIds.map((id) => ({ id, orig: id === "SEC-001" || id === "SEC-004" ? "Ноцтой" : "Дунд", title: "(AUDIT_REPORT.md)", group: "X" })));
let md = "# Давхар шалгалтын үр дүн (1.5-р үе шат)\n\nЭх: `audit/verify/out-*.md` (бие даасан Sonnet шалгагч, аудитыг харалгүй, \"үгүйсгэх\" даалгавартай). Эцсийн ач холбогдол = шалгагчийн санал, **KEEP** гэснийг зохицуулагч хэвээр үлдээсэн (зөрүү — хэрэглэгчид мэдэгдсэн).\n\n";
const final = (r) => KEEP[r.id] ?? (verdict[r.id]?.sev || r.orig);
const rs = rows.filter((r) => ["Ноцтой", "Дунд"].includes(r.orig));
const cnt = (f) => rs.filter(f).length;
md += `| | Тоо |\n|---|---|\n| Шалгасан (Ноцтой+Дунд) | ${rs.length} |\n| Баталгаажсан | ${cnt((r) => verdict[r.id]?.v === "Баталгаажсан")} |\n| Хэсэгчлэн (зарим хэсэг худал) | ${cnt((r) => verdict[r.id]?.v === "Хэсэгчлэн")} |\n| Тодорхойгүй | ${cnt((r) => verdict[r.id]?.v === "Тодорхойгүй")} |\n| Худал дохио | ${cnt((r) => verdict[r.id]?.v === "Худал дохио")} |\n| Шалгагдаагүй | ${cnt((r) => !verdict[r.id])} |\n| Эцсийн Ноцтой | ${cnt((r) => final(r) === "Ноцтой")} |\n| Эцсийн Дунд | ${cnt((r) => final(r) === "Дунд")} |\n| Эцсийн Бага | ${cnt((r) => final(r) === "Бага")} |\n\n`;
md += "| ID | Анх | Эцсийн | Дүгнэлт | Тэмдэглэл | Хэсэг |\n|---|---|---|---|---|---|\n";
for (const r of rs) md += `| ${r.id} | ${r.orig} | ${final(r)}${KEEP[r.id] ? " (KEEP)" : ""} | ${verdict[r.id]?.v ?? "—"} | ${(verdict[r.id]?.note ?? "").replace(/\|/g, "/")} | ${r.group} |\n`;
fs.writeFileSync("docs/improvement/audit/VERIFICATION.md", md);
console.log(md.split("\n").slice(4, 16).join("\n"));
