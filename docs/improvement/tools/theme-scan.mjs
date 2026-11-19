// Phase 5 theme scan — classifies hardcoded colors by semantic role (heuristic).
// Usage: node docs/improvement/tools/theme-scan.mjs [--json out.json]
import fs from "node:fs";
import path from "node:path";

const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) files.push(p.split(path.sep).join("/"));
  }
})("src");

const ROLE = {
  red: "danger", rose: "danger",
  amber: "warning", orange: "warning", yellow: "warning",
  green: "success", emerald: "success", teal: "success", lime: "success",
  blue: "info", sky: "info", cyan: "info", indigo: "info",
  violet: "category", purple: "category", fuchsia: "category", pink: "category",
  slate: "neutral", gray: "neutral", zinc: "neutral", neutral: "neutral", stone: "neutral",
};
const pal = /(?<![\w-])((?:dark:|hover:|focus:|group-hover:|data-\[[^\]]+\]:)*)(bg|text|border|ring|fill|stroke|from|to|via|divide|outline|accent|decoration|placeholder)-(red|rose|amber|orange|yellow|green|emerald|teal|lime|blue|sky|cyan|indigo|violet|purple|fuchsia|pink|slate|gray|zinc|neutral|stone)-(\d{2,3})(?:\/\d+)?/g;
const fixed = /(?<![\w-])((?:dark:|hover:)*)(bg|text|border)-(white|black)(?:\/\d+)?(?![\w-])/g;
const hex = /["'`](#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?)["'`]/g;

const out = { byRole: {}, byProp: {}, fixed: {}, hexFiles: {}, files: {}, lightOnlyLines: [], dataFiles: [] };
for (const f of files) {
  const lines = fs.readFileSync(f, "utf8").split(/\r?\n/);
  let n = 0;
  lines.forEach((l, i) => {
    if (/^\s*(\/\/|\*)/.test(l)) return;
    let m, any = false, hasDark = /dark:/.test(l);
    pal.lastIndex = 0;
    while ((m = pal.exec(l))) {
      any = true; n++;
      const role = ROLE[m[3]];
      const k = `${role}${m[1].includes("dark:") ? " (dark:)" : ""}`;
      out.byRole[k] = (out.byRole[k] ?? 0) + 1;
      out.byProp[m[2]] = (out.byProp[m[2]] ?? 0) + 1;
    }
    fixed.lastIndex = 0;
    while ((m = fixed.exec(l))) { out.fixed[m[0]] = (out.fixed[m[0]] ?? 0) + 1; n++; }
    hex.lastIndex = 0;
    while ((m = hex.exec(l))) { out.hexFiles[f] = (out.hexFiles[f] ?? 0) + 1; n++; }
    if (any && !hasDark && /(bg|text|border)-\w+-(50|100|200|700|800|900|950)\b/.test(l)) out.lightOnlyLines.push(`${f}:${i + 1}`);
  });
  if (n) out.files[f] = n;
}
const total = Object.values(out.byRole).reduce((a, b) => a + b, 0);
console.log("palette occurrences:", total, "files with any hardcoded color:", Object.keys(out.files).length);
console.log("by role:", JSON.stringify(out.byRole));
console.log("by prop:", JSON.stringify(out.byProp));
console.log("white/black top:", JSON.stringify(Object.entries(out.fixed).sort((a, b) => b[1] - a[1]).slice(0, 12)));
console.log("hex files:", Object.keys(out.hexFiles).length, "hex total:", Object.values(out.hexFiles).reduce((a, b) => a + b, 0));
console.log("light-only lines (no dark: pair, extreme shade):", out.lightOnlyLines.length);
const j = process.argv.indexOf("--json");
if (j > 0) fs.writeFileSync(process.argv[j + 1], JSON.stringify(out, null, 2));
