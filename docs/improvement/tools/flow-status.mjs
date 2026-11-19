// Annotates the audit flow tables (audit/sections/G*.md, rows whose last cell starts with "Алдаатай")
// with the current finding status from FINDING_STATUS.md. Idempotent: replaces a previous annotation.
//   all cited IDs fixed            → "… → **Засагдсан (3–4-р үе шат)**"
//   some fixed / some deferred     → "… → **Хэсэгчлэн**: засагдсан …; хойшилсон …"
// Usage: node docs/improvement/tools/flow-status.mjs   (run finding-status.mjs first)
import fs from "node:fs";
import { execSync } from "node:child_process";

const ROOT = "docs/improvement";
const status = new Map();
for (const line of fs.readFileSync(`${ROOT}/FINDING_STATUS.md`, "utf8").split("\n")) {
  const m = /^\| ([A-Z][A-Z0-9]+-\d{3}) \| [^|]*\| [^|]*\| ([^|]+?) \| ([^|]*?) \|/.exec(line);
  if (m) status.set(m[1], { st: m[2].trim(), note: m[3].trim() });
}

// IDs outside INDEX (e.g. SEC-*) count as fixed when a commit message cites them
const cited = new Set(execSync("git log --all --format=%B", { encoding: "utf8", maxBuffer: 64 << 20 }).match(/\b[A-Z][A-Z0-9]+-\d{3}\b/g) ?? []);
const isFixed = (id) => (status.has(id) ? ["Засагдсан", "Нийцнэ"].includes(status.get(id).st) : cited.has(id));

// Rows that cite no ID: mapped by hand from the section context (file + first cell).
const ROW_IDS = {
  "G3.md|Цуцлах": ["TASK-008"],
  "G5.md|Аудитори (units, Q-30)": ["ANN-005"],
  "G5.md|Мессеж илгээх": ["CHAT-005"],
  "G5.md|Хавсралт upload": ["FILE-001"],
  "G5.md|@mention мэдэгдэл (Q-60)": ["CHAT-006"],
  "G5.md|Файл хуулах": ["FILE-001", "FILE-003"],
  "G5.md|Нэр солих/зөөх/устгах": ["FILE-002"],
  "G5.md|Хавсралт": ["LET-001"],
  "G5.md|Нээх/уншсан": ["LET-003"],
  "G5.md|Нээх / Хүлээн авах (Q-47)": ["REQ-003"],
  "G5.md|Гүйцэтгэх/татгалзах": ["REQ-001"],
  "G5.md|Харах эрх (Q-28)": ["REQ-004"],
  "G5.md|Дахин хуваарилах (Q-28)": ["REQ-004"],
  "G5.md|Хавсралт татах": ["REQ-002", "FILE-005"],
  "G2.md|Батлах / түгжих / мэдэгдэх": ["SCHED-004"],
  "G3.md|Дахин нээх (HR/org-admin)": ["EVAL-002"],
  "G5.md|Эзэмшил шилжүүлэх": ["FILE-002"],
  "G5.md|Захидал илгээх": ["LET-002"],
  "G5.md|Хариу": ["LET-002"],
  "G5.md|Жагсаалт": ["LET-004"],
  "G5.md|Зураг upload": ["FILE-001"],
  "G5.md|Тайлан": ["REQ-006"],
  "G5.md|CRUD (values:manage)": ["VAL-001"],
  // No finding ID in the audit (Бага notes) — left as written: quiz Excel import, announcement
  // pin audit, chat SSE/groups, file share sub-units, request create, values reorder.
};

const MARK = " → **";
let rowsTouched = 0;
for (const file of fs.readdirSync(`${ROOT}/audit/sections`).filter((f) => /^G\d\.md$/.test(f))) {
  const path = `${ROOT}/audit/sections/${file}`;
  const lines = fs.readFileSync(path, "utf8").split("\n");
  const out = lines.map((line) => {
    if (!line.startsWith("|")) return line;
    const cells = line.split("|");
    // last real cell is cells[cells.length - 2]
    const i = cells.length - 2;
    const cell = cells[i] ?? "";
    if (!/^\s*(Алдаатай|Дутуу)/.test(cell)) return line;
    const base = cell.includes(MARK) ? cell.slice(0, cell.indexOf(MARK)) : cell.replace(/\s+$/, "");
    // IDs in the state cell, else anywhere in the row (G2 tables cite them in the "Бодит" column)
    let ids = [...new Set(base.match(/[A-Z][A-Z0-9]+-\d{3}/g) ?? [])];
    if (ids.length === 0) ids = [...new Set(cells.slice(0, i).join("|").match(/[A-Z][A-Z0-9]+-\d{3}/g) ?? [])];
    if (ids.length === 0) ids = ROW_IDS[`${file}|${(cells[1] ?? "").trim()}`] ?? [];
    if (ids.length === 0) return line;
    const fixed = ids.filter(isFixed);
    const other = ids.filter((id) => !isFixed(id));
    const tag = other.length === 0
      ? `${MARK}Засагдсан (3–4-р үе шат)**`
      : `${MARK}Хэсэгчлэн**: засагдсан ${fixed.join(", ") || "—"}; үлдсэн ${other.map((id) => `${id} (${status.get(id)?.note || status.get(id)?.st || "?"})`).join(", ")}`;
    cells[i] = `${base.replace(/\s+$/, "")}${tag} `;
    rowsTouched++;
    return cells.join("|");
  });
  fs.writeFileSync(path, out.join("\n"));
}
console.log(`flow rows annotated: ${rowsTouched}`);
