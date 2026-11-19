// Phase 5 codemod: Tailwind palette classes → theme tokens (THEME_TOKENS.md §4, approved 2026-11-19).
// Usage: node docs/improvement/tools/theme-codemod.mjs [--dry] [paths...]   (default: src)
// Line-based and heuristic: review the diff and the visual snapshots afterwards.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const roots = args.filter((a) => !a.startsWith("--"));

const ALLOW = [
  /CertificateButton\.tsx$/,
  /quiz\/live\/\[sessionId\]\/_components\//,
  /feed\/_components\/MediaViewer\.tsx$/,
  /lib\/emoji-categories\.ts$/,
  /\.test\.tsx?$/,
];

// Status families carry meaning; the rest are categorical and map to distinct chart colors so that
// side-by-side categories (e.g. blue vs cyan vs lime cards) stay distinguishable.
const STATUS = {
  green: "success", emerald: "success",
  amber: "warning", yellow: "warning",
  red: "danger", rose: "danger",
  blue: "info", sky: "info",
};
const CHART = {
  violet: "chart-3", purple: "chart-3", fuchsia: "chart-3", pink: "chart-5",
  teal: "chart-6", cyan: "chart-6", lime: "chart-2", orange: "chart-7", indigo: "chart-8",
};
const NEUTRAL = new Set(["slate", "gray", "zinc", "neutral", "stone"]);
const FAMS = [...Object.keys(STATUS), ...Object.keys(CHART), ...NEUTRAL].join("|");
const PROPS = "bg|text|border|ring|fill|stroke|from|to|via|divide|outline|accent|decoration|placeholder";

// prefix (variants) + prop + family + shade + optional /opacity
const CLASS = new RegExp(`(?<![\\w-])((?:[a-z-]+:|data-\\[[^\\]]+\\]:|\\[[^\\]]+\\]:)*)(${PROPS})-(${FAMS})-(\\d{2,3})(\\/\\d+)?(?![\\w-])`, "g");

function mapStatus(prop, s, shade, op, prefix) {
  const hover = /hover:|focus:|active:/.test(prefix);
  switch (prop) {
    case "text":
    case "decoration":
    case "placeholder":
      if (shade <= 200) return `${prop}-${s}-foreground${op}`;
      if (shade <= 600) return `${prop}-${s}${op}`;
      return `${prop}-${s}-emphasis${op}`;
    case "bg":
      if (shade <= 200) return `bg-${s}-subtle${op}`;
      if (hover && !op) return `bg-${s}/90`;
      return `bg-${s}${op}`;
    case "border":
    case "divide":
    case "outline":
      if (op) return `${prop}-${s}${op}`;
      return shade <= 300 ? `${prop}-${s}/30` : `${prop}-${s}`;
    case "ring":
      return op ? `ring-${s}${op}` : shade <= 300 ? `ring-${s}/30` : `ring-${s}`;
    default: // fill stroke from to via accent
      return `${prop}-${s}${op}`;
  }
}

function mapChart(prop, c, shade, op) {
  switch (prop) {
    case "bg":
      if (op) return `bg-${c}${op}`;
      return shade <= 200 ? `bg-${c}/15` : `bg-${c}`;
    case "border":
    case "divide":
    case "outline":
    case "ring":
      if (op) return `${prop}-${c}${op}`;
      return shade <= 300 ? `${prop}-${c}/30` : `${prop}-${c}`;
    default:
      return `${prop}-${c}${op}`;
  }
}

function mapNeutral(prop, shade, op) {
  switch (prop) {
    case "text":
    case "placeholder":
      return shade >= 700 ? `${prop}-foreground${op}` : `${prop}-muted-foreground${op}`;
    case "bg":
      if (shade <= 300) return `bg-muted${op}`;
      if (shade <= 600) return `bg-muted-foreground${op}`;
      return `bg-foreground${op}`;
    case "border":
    case "divide":
    case "outline":
    case "ring":
      return `${prop}-border${op}`;
    case "fill":
    case "stroke":
      return `${prop}-muted-foreground${op}`;
    default:
      return `${prop}-muted${op}`;
  }
}

function mapClass(prefix, prop, fam, shade, op = "") {
  shade = Number(shade);
  if (STATUS[fam]) {
    if (fam === "yellow" && shade >= 300 && shade <= 500 && ["text", "fill", "stroke"].includes(prop)) return `${prefix}${prop}-star${op}`;
    return prefix + mapStatus(prop, STATUS[fam], shade, op, prefix);
  }
  if (CHART[fam]) return prefix + mapChart(prop, CHART[fam], shade, op);
  return prefix + mapNeutral(prop, shade, op);
}

function transformLine(line) {
  if (/^\s*(\/\/|\*)/.test(line)) return line;
  const matches = [...line.matchAll(CLASS)];
  if (!matches.length) return line;
  // props that have a non-dark palette class on this line → their dark: palette twins are redundant
  const lightProps = new Set(matches.filter((m) => !m[1].includes("dark:")).map((m) => `${m[1]}|${m[2]}`));
  const hasSolidBg = (fam) => matches.some((m) => !m[1] && m[2] === "bg" && m[3] === fam && Number(m[4]) >= 400);
  let out = line.replace(CLASS, (all, prefix, prop, fam, shade, op) => {
    if (prefix.includes("dark:")) {
      const lightPrefix = prefix.replace("dark:", "");
      if (lightProps.has(`${lightPrefix}|${prop}`)) return "\u0000"; // drop
    }
    return mapClass(prefix, prop, fam, shade, op ?? "");
  });
  // text-white on a converted solid status fill → that status' foreground
  const solid = matches.find((m) => !m[1] && m[2] === "bg" && STATUS[m[3]] && Number(m[4]) >= 400 && hasSolidBg(m[3]));
  if (solid) out = out.replace(/(?<![\w-:])text-white(?![\w/-])/, `text-${STATUS[solid[3]]}-foreground`);
  // remove dropped classes and collapse the whitespace they leave
  out = out.replace(/ ?\u0000/g, "").replace(/\u0000 ?/g, "");
  // exact duplicates created by the mapping (e.g. "bg-success-subtle dark:bg-success-subtle")
  out = out.replace(/(?<![\w-:])dark:([\w/-]+)(?=[\s"'`])/g, (all, cls) =>
    new RegExp(`(?<![\\w:-])${cls.replace(/[/]/g, "\\/")}(?![\\w/-])`).test(out.replace(all, "")) ? "\u0000" : all,
  ).replace(/ ?\u0000/g, "");
  return out;
}

const files = [];
for (const r of roots.length ? roots : ["src"]) {
  (function walk(p) {
    const st = fs.statSync(p);
    if (st.isDirectory()) for (const e of fs.readdirSync(p)) walk(path.join(p, e));
    else if (/\.tsx?$/.test(p)) files.push(p.split(path.sep).join("/"));
  })(r);
}

let changedFiles = 0;
let changedLines = 0;
for (const f of files) {
  if (ALLOW.some((r) => r.test(f))) continue;
  const src = fs.readFileSync(f, "utf8");
  const eol = src.includes("\r\n") ? "\r\n" : "\n";
  const lines = src.split(/\r?\n/);
  let n = 0;
  const next = lines.map((l) => {
    const t = transformLine(l);
    if (t !== l) n++;
    return t;
  });
  if (n) {
    changedFiles++;
    changedLines += n;
    if (!DRY) fs.writeFileSync(f, next.join(eol));
  }
}
console.log(`${DRY ? "[dry] " : ""}files: ${changedFiles}, lines: ${changedLines}`);
