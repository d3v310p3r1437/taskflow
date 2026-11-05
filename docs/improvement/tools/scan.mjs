// Static audit scan (heuristic — every hit must be confirmed by reading code).
// Usage: node docs/improvement/tools/scan.mjs  → docs/improvement/audit/static-scan.json + summary on stdout
import fs from "node:fs";
import path from "node:path";

const ROOT = "src";
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(tsx?|css)$/.test(e.name)) files.push(p.split(path.sep).join("/"));
  }
})(ROOT);

const out = { colors: [], actions: [], apiRoutes: [], orgFilter: [], awaitNotify: [], rawInsertNotify: [], errMessageLeak: [], alertCalls: [] };

// 1) Hardcoded colors (Д): hex, bg-white/text-black etc., inline style colors, palette classes without dark:
const hex = /#[0-9a-fA-F]{3,8}\b/;
const fixedClass = /\b(bg-white|bg-black|text-white|text-black|border-white|border-black)\b/;
const palette = /\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g;
const inlineColor = /style=\{\{[^}]*(?:color|background|border)[^}]*\}\}/;

for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  const lines = src.split(/\r?\n/);
  const isCss = f.endsWith(".css");
  lines.forEach((l, i) => {
    const loc = `${f}:${i + 1}`;
    if (!isCss && !/^\s*(\/\/|\*)/.test(l)) {
      if (hex.test(l) && !/import|url\(|&#|\bhref=|test\(/.test(l)) out.colors.push({ loc, kind: "hex", text: l.trim().slice(0, 160) });
      if (fixedClass.test(l)) out.colors.push({ loc, kind: "fixed-class", text: l.trim().slice(0, 160) });
      const pal = l.match(palette);
      if (pal && !/dark:/.test(l)) out.colors.push({ loc, kind: "palette-no-dark", text: pal.join(" ").slice(0, 160) });
      if (inlineColor.test(l)) out.colors.push({ loc, kind: "inline-style-color", text: l.trim().slice(0, 160) });
      if (/await\s+notify\(/.test(l)) out.awaitNotify.push(loc);
      if (/insert\(\s*notifications\s*\)/.test(l)) out.rawInsertNotify.push(loc);
      if (/error:\s*(?:err|e|error)(?:\s+as\s+Error)?\.message|err instanceof Error \? err\.message/.test(l)) out.errMessageLeak.push(loc);
      if (/\balert\(/.test(l)) out.alertCalls.push(loc);
    }
  });

  // 2) Server actions (В): exported async functions in "use server" files and their guards
  if (f.startsWith("src/server/actions/") && /^["']use server["']/m.test(src)) {
    const re = /export\s+async\s+function\s+(\w+)\s*\(([^)]*)\)/g;
    let m; const starts = [];
    while ((m = re.exec(src))) starts.push({ name: m[1], params: m[2], idx: m.index });
    starts.forEach((s, k) => {
      const body = src.slice(s.idx, k + 1 < starts.length ? starts[k + 1].idx : src.length);
      const line = src.slice(0, s.idx).split("\n").length;
      out.actions.push({
        loc: `${f}:${line}`, name: s.name,
        requirePermission: /requirePermission\(|requireAnyPermission\(|hasPermission\(/.test(body),
        // direct guards, or local helper guards (getReadScope, getWriteScope, assertX, requireX, ...)
        requireSession: /requireSession\(|getSessionOrgId\(|auth\.api\.getSession|getCurrentUser\(|\b\w*(?:Scope|Guard|guard)\w*\(|\b(?:assert|require|authorize|ensure)\w*\(/.test(body),
        orgIdParam: /organizationId\s*[:?]/.test(s.params),
        transaction: /\.transaction\(/.test(body),
        writes: /\.(insert|update|delete)\(/.test(body),
        orgFilterMentions: (body.match(/organizationId|organization_id|orgId/g) ?? []).length,
      });
    });
  }

  // 3) API routes: auth check present?
  if (/^src\/app\/(api|uploads)\/.*route\.ts$/.test(f)) {
    out.apiRoutes.push({
      loc: f,
      methods: [...src.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)/g)].map((x) => x[1]),
      session: /getSession|requireSession|requirePermission|auth\.handler|toNextJsHandler/.test(src),
      permission: /requirePermission|hasPermission|getMyPermissions/.test(src),
    });
  }
}

fs.mkdirSync("docs/improvement/audit", { recursive: true });
fs.writeFileSync("docs/improvement/audit/static-scan.json", JSON.stringify(out, null, 2));

const byKind = out.colors.reduce((a, c) => ((a[c.kind] = (a[c.kind] ?? 0) + 1), a), {});
const colorFiles = new Set(out.colors.map((c) => c.loc.split(":")[0])).size;
const acts = out.actions;
console.log("colors:", JSON.stringify(byKind), "files:", colorFiles);
console.log("actions:", acts.length,
  "| no session/perm:", acts.filter((a) => !a.requirePermission && !a.requireSession).length,
  "| writes w/o permission:", acts.filter((a) => a.writes && !a.requirePermission).length,
  "| orgId param:", acts.filter((a) => a.orgIdParam).length,
  "| multi-write w/o tx:", acts.filter((a) => a.writes && !a.transaction).length);
console.log("no-guard actions:", acts.filter((a) => !a.requirePermission && !a.requireSession).map((a) => `${a.name}@${a.loc}`).join(", "));
console.log("orgId-param actions:", acts.filter((a) => a.orgIdParam).map((a) => `${a.name}@${a.loc}`).join(", "));
console.log("api routes:", out.apiRoutes.map((r) => `${r.loc} [${r.methods}] session=${r.session} perm=${r.permission}`).join("\n  "));
console.log("await notify:", out.awaitNotify.join(", "));
console.log("raw notifications insert:", out.rawInsertNotify.join(", "));
console.log("err.message returned:", out.errMessageLeak.length, "| alert():", out.alertCalls.length);
