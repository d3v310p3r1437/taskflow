// Checks that every file in modules/_files/<m>.txt is listed in modules/<m>.md section 16.
// Usage: node docs/improvement/tools/check-coverage.mjs
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "modules");
const lists = fs.readdirSync(path.join(root, "_files")).filter((f) => f.endsWith(".txt"));
let total = 0, full = 0, partial = 0, missing = 0;
const rows = [];
for (const l of lists) {
  const m = l.replace(/\.txt$/, "");
  const files = fs.readFileSync(path.join(root, "_files", l), "utf8").split(/\r?\n/).filter(Boolean);
  const mdPath = path.join(root, `${m}.md`);
  const md = fs.existsSync(mdPath) ? fs.readFileSync(mdPath, "utf8") : "";
  const sec = md.split(/^## 16\b.*$/m)[1] ?? "";
  const lines = sec.split(/\r?\n/).filter((x) => /^- \[[x~ ]\]/.test(x));
  let f = 0, p = 0, miss = [];
  for (const file of files) {
    // match on full path or on the path tail after the route group / basename
    const tail = file.replace(/^src\/app\/\(app\)\/\(guarded\)\//, "");
    const hit = lines.find((x) => x.includes(file) || x.includes(tail) || x.includes(path.basename(file)));
    if (!hit) miss.push(file);
    else if (/^- \[~\]/.test(hit) || /хэсэгчлэн|логикийн мөрөөр|бүтцээр/.test(hit)) p++;
    else f++;
  }
  total += files.length; full += f; partial += p; missing += miss.length;
  rows.push(`${m.padEnd(15)} ${String(files.length).padStart(4)}  full ${String(f).padStart(4)}  partial ${String(p).padStart(4)}  missing ${String(miss.length).padStart(4)}${md ? "" : "  (md байхгүй)"}`);
}
console.log(rows.join("\n"));
console.log(`\nНийт ${total} файл: бүтэн ${full}, хэсэгчлэн ${partial}, жагсаалтад байхгүй ${missing}`);
