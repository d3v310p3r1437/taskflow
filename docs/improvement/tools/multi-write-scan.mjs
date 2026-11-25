// Phase 8.3 (CODE-003): exported server actions with 2+ separate DB writes outside a transaction.
// A write = `db.insert|update|delete(` or `dbSystem.…(`; writes inside `db.transaction(`/`withOrg(`
// callbacks are atomic and not counted. `void writeAuditLog(...)`/notify are fire-and-forget by design.
// Usage: node docs/improvement/tools/multi-write-scan.mjs [--json]
import fs from "node:fs";
import path from "node:path";

const dir = "src/server/actions";
const rows = [];

function matchClose(s, i) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '"' || c === "'" || c === "`") {
      const q = c; j++;
      while (j < s.length && s[j] !== q) { if (s[j] === "\\") j++; j++; }
      continue;
    }
    if (c === "/" && s[j + 1] === "/") { while (j < s.length && s[j] !== "\n") j++; continue; }
    if (c === "/" && s[j + 1] === "*") { j = s.indexOf("*/", j + 2) + 1; continue; }
    if ("({[".includes(c)) d++;
    else if (")}]".includes(c)) { d--; if (d === 0) return j; }
  }
  return s.length - 1;
}

/** Remove the bodies of transaction/withOrg callbacks so their writes are not counted. */
function stripAtomic(body) {
  let out = "";
  let pos = 0;
  const re = /\b(?:db|dbSystem|tx)\.transaction\(|\bwithOrg\(/g;
  let m;
  while ((m = re.exec(body))) {
    if (m.index < pos) continue;
    const open = body.indexOf("(", m.index);
    const close = matchClose(body, open);
    out += body.slice(pos, m.index) + "__ATOMIC__";
    pos = close + 1;
    re.lastIndex = pos;
  }
  return out + body.slice(pos);
}

for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".ts") && !x.endsWith(".test.ts"))) {
  const src = fs.readFileSync(path.join(dir, f), "utf8");
  for (const m of src.matchAll(/export async function (\w+)\s*\(/g)) {
    const braceAt = src.indexOf("{", matchClose(src, src.indexOf("(", m.index)));
    const body = src.slice(braceAt, matchClose(src, braceAt) + 1);
    const outside = stripAtomic(body);
    const writes = [...outside.matchAll(/\b(?:db|dbSystem)\s*\.\s*(insert|update|delete)\s*\(/g)].map((w) => w[1]);
    if (writes.length >= 2) {
      const line = src.slice(0, m.index).split("\n").length;
      rows.push({ file: `${dir}/${f}`, line, action: m[1], writes: writes.length, kinds: writes.join(",") });
    }
  }
}
rows.sort((a, b) => b.writes - a.writes || a.file.localeCompare(b.file));
if (process.argv.includes("--json")) console.log(JSON.stringify(rows, null, 2));
else {
  console.log(`${rows.length} actions with 2+ non-atomic writes`);
  for (const r of rows) console.log(`${r.writes}\t${r.file}:${r.line}\t${r.action}\t${r.kinds}`);
}
