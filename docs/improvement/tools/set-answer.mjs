// Writes the user's answer into the last ("Хариулт") column of BUSINESS_RULES_ANSWERS.md
// and BUSINESS_RULES.md §1.
// Usage: node docs/improvement/tools/set-answer.mjs Q-04 "Б — зөвхөн үнэлэгдсэнийг (2026-11-05)" [Q-05 "…" ...]
import fs from "node:fs";

const args = process.argv.slice(2);
const files = ["docs/improvement/BUSINESS_RULES_ANSWERS.md", "docs/improvement/BUSINESS_RULES.md"];
for (const file of files) {
  let lines = fs.readFileSync(file, "utf8").split("\n");
  for (let i = 0; i < args.length; i += 2) {
    const id = args[i], ans = args[i + 1].replace(/\|/g, "/");
    const idx = lines.findIndex((l) => l.startsWith(`| ${id} |`));
    if (idx < 0) { console.error(`${file}: ${id} олдсонгүй`); continue; }
    const cells = lines[idx].replace(/\r$/, "").split("|");
    cells[cells.length - 2] = ` ✅ ${ans} `;
    lines[idx] = cells.join("|");
  }
  fs.writeFileSync(file, lines.join("\n"));
}
console.log("ok", args.filter((_, i) => i % 2 === 0).join(" "));
