// Builds docs/improvement/FINDING_STATUS.md: every audit finding (audit/INDEX.md) → status with evidence.
//   «Засагдсан»  — the ID (or a range like BADGE-001..004) is cited in a commit message on this repo
//                   or in a ✅ line of PROGRESS.md (evidence = commit hash / "PROGRESS").
//   «Хойшилсон» — not fixed; category Д → 5-р үе шат, Ж → 8-р, DEP → 7-р (PHASE4_PLAN «Хамрахгүй»).
//   «Нээлттэй»  — anything else (needs a human decision; listed first).
// Usage: node docs/improvement/tools/finding-status.mjs
import fs from "node:fs";
import { execSync } from "node:child_process";

const ROOT = "docs/improvement";
const idRe = /\b([A-Z][A-Z0-9]{1,5})-(\d{3})(?:\s*(?:\.\.|–|-)\s*(?:\1-)?(\d{3}))?\b/g;

const slashRe = /\b([A-Z][A-Z0-9]{1,5})-(\d{3}(?:\/\d{3})+)\b/g; // "R360-002/003/004"

function expand(text, onId) {
  for (const m of text.matchAll(slashRe)) for (const n of m[2].split("/")) onId(`${m[1]}-${n}`);
  for (const m of text.matchAll(idRe)) {
    const [, mod, a, b] = m;
    const from = Number(a), to = b ? Number(b) : from;
    if (to < from || to - from > 20) { onId(`${mod}-${a}`); continue; }
    for (let n = from; n <= to; n++) onId(`${mod}-${String(n).padStart(3, "0")}`);
  }
}

// evidence: commit messages
const evidence = new Map();
const log = execSync('git log --all --format=%h%x1f%B%x1e', { encoding: "utf8", maxBuffer: 64 << 20 });
for (const rec of log.split("\x1e")) {
  const [hash, body] = rec.split("\x1f");
  if (!body) continue;
  expand(body, (id) => { if (!evidence.has(id)) evidence.set(id, hash.trim()); });
}
// evidence: ✅ lines (and their sub-bullets) in PROGRESS.md
let inDone = false;
for (const line of fs.readFileSync(`${ROOT}/PROGRESS.md`, "utf8").split("\n")) {
  if (/^- /.test(line)) inDone = line.includes("✅");
  if (!inDone) continue;
  if (/хойшил|засагдаагүй|бүртгэв/i.test(line)) continue;
  expand(line, (id) => { if (!evidence.has(id)) evidence.set(id, "PROGRESS"); });
}

// Manually verified (ID not cited in a commit message) — each with its evidence.
const OVERRIDES = {
  "FILE-004": ["Засагдсан", "3-р үе шат: нэгдсэн validateUpload (src/lib/storage/validate-upload.ts)"],
  "TASK-003": ["Засагдсан", "3-р үе шат (SEC-001): src/server/queries/org-units.ts — \"use server\" биш"],
  "LEAVE-009": ["Хойшилсон", "LEAVE-004 Журам А/191 дэд багц: карт өнөөдрөөр, хүсэлт эхлэх өдрөөр шалгадаг (нэг дүрмийн функц)"],
  "WS-005": ["Засагдсан", "efb8e5d (8.7): draft puzzle-ийг тоглогчид өгөхгүй, хасагдсан тоглогчийн stream дуусна"],
  "WS-006": ["Хойшилсон", "ROADMAP RM-12 (тоглоомын дизайн)"],
  "OPS-006": ["Хойшилсон", "backup гадаад хуулбар + restore туршилт — хэрэглэгчийн шийдвэр хүлээгдэж байна (commit-д «үлдсэн» гэж дурдагдсан, засагдаагүй)"],
  "AUTH-007": ["Хойшилсон", "хэсэгчлэн: RLS 1-р шат (3.7) + 8b (ХН 16 хүснэгт, uploads, auth баганын эрх); үлдсэн users + бусад → ROADMAP RM-07 (3-р шат)"],
  "CW-005": ["Нийцнэ", "аудитын эерэг тэмдэглэл"],
  "SURV-005": ["Нийцнэ", "аудитын эерэг тэмдэглэл"],
  "SURV-006": ["Нийцнэ", "аудитын эерэг тэмдэглэл"],
  "WS-004": ["Нийцнэ", "аудитын эерэг тэмдэглэл (CW-002/003 4.7-д)"],
};

const rows = [];
for (const line of fs.readFileSync(`${ROOT}/audit/INDEX.md`, "utf8").split("\n")) {
  const m = /^\| ([A-Z][A-Z0-9]+-\d{3}) \| ([^|]+)\| ([^|]*)\| ([^|]*)\|/.exec(line);
  if (!m) continue;
  const [, id, sev, cat, title] = m.map((s) => s.trim());
  let status, note;
  if (OVERRIDES[id]) { [status, note] = OVERRIDES[id]; }
  else if (evidence.has(id)) { status = "Засагдсан"; note = evidence.get(id); }
  else if (id.startsWith("DEP-")) { status = "Хойшилсон"; note = "7-р үе шат"; }
  else if (/Ж/.test(cat) && !/[АБ]/.test(cat)) { status = "Хойшилсон"; note = "8-р үе шат"; }
  else if (/Д/.test(cat) && !/[АБ]/.test(cat)) { status = "Хойшилсон"; note = "5-р үе шат"; }
  else { status = "Нээлттэй"; note = ""; }
  rows.push({ id, sev, cat, title: title.replace(/\s+/g, " ").slice(0, 110), status, note });
}

const order = { "Нээлттэй": 0, "Хойшилсон": 1, "Засагдсан": 2, "Нийцнэ": 3 };
const sevOrder = { "Ноцтой": 0, "Дунд": 1, "Бага": 2, "?": 3 };
rows.sort((a, b) => order[a.status] - order[b.status] || (sevOrder[a.sev] ?? 9) - (sevOrder[b.sev] ?? 9) || a.id.localeCompare(b.id));

const count = (st, sv) => rows.filter((r) => r.status === st && (!sv || r.sev === sv)).length;
const out = [
  "# Аудитын олдворын төлөв (автомат — `tools/finding-status.mjs`)",
  "",
  "«Засагдсан» = ID нь commit мессеж эсвэл PROGRESS.md-ийн ✅ мөрөнд иш татагдсан (нотолгоо баганад). «Хойшилсон» = ангиллаар дараагийн үе шатанд (Д→5, DEP→7, Ж→8). «Нийцнэ» = аудитын эерэг тэмдэглэл (алдаа биш). «Нээлттэй» = шийдвэр/шалгалт шаардлагатай.",
  "",
  "| Төлөв | Ноцтой | Дунд | Бага | ? | Нийт |",
  "|---|---|---|---|---|---|",
  ...["Нээлттэй", "Хойшилсон", "Засагдсан", "Нийцнэ"].map((st) =>
    `| ${st} | ${count(st, "Ноцтой")} | ${count(st, "Дунд")} | ${count(st, "Бага")} | ${count(st, "?")} | ${count(st)} |`),
  "",
  "| ID | Ач | Ангилал | Төлөв | Нотолгоо / хаана | Тайлбар |",
  "|---|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.id} | ${r.sev} | ${r.cat} | ${r.status} | ${r.note} | ${r.title} |`),
  "",
];
fs.writeFileSync(`${ROOT}/FINDING_STATUS.md`, out.join("\n"));
console.log(["Нээлттэй", "Хойшилсон", "Засагдсан", "Нийцнэ"].map((s) => `${s}: ${count(s)}`).join(", "));
