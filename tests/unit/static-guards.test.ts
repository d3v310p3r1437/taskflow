/**
 * Phase-2 static guards: freeze today's state so regressions fail and fixes are noticed.
 * - every "use server" export must call a session/permission guard (SEC-001 class)
 * - no new actions taking a client-supplied organization id (CLAUDE.md: never trust it)
 * - no arbitrary color classes (CLAUDE.md styling rule)
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { listServerActions, takesOrgIdParam } from "./server-action-guards";

const actions = listServerActions();
const key = (a: { file: string; name: string }) => `${a.file.replace("src/server/actions/", "")}#${a.name}`;
const byKey = new Map(actions.map((a) => [key(a), a]));

// Known unguarded actions → audit id. Remove an entry once the action is guarded.
// SEC-001 / PLAT-003 fixed in phase 3: layout checks moved to src/server/jobs, helpers to src/server/queries.
const UNGUARDED_KNOWN: Record<string, string> = {};

// Actions that accept an organization id from the caller (guarded ones use it as a super-admin override).
const ORG_ID_PARAM_KNOWN = new Set([
  "employee-employment.ts#listOrgUnitsForHr",
  "employee-employment.ts#listPositionsForHr",
  "employee-employment.ts#getOrgNameForHr",
  "unit-types.ts#getUnitTypes",
]);

describe("server actions: session/permission guard", () => {
  it("finds the server action modules", () => {
    expect(actions.length).toBeGreaterThan(400);
  });

  it("no unguarded action outside the known list", () => {
    const unguarded = actions.filter((a) => !a.guarded).map(key);
    expect(unguarded.filter((k) => !(k in UNGUARDED_KNOWN))).toEqual([]);
  });

  it("every known-list entry still exists", () => {
    expect(Object.keys(UNGUARDED_KNOWN).filter((k) => !byKey.has(k))).toEqual([]);
  });

  for (const [k, id] of Object.entries(UNGUARDED_KNOWN)) {
    knownBug(id, `${k} calls a session/permission guard`, () => {
      expect(byKey.get(k)?.guarded).toBe(true);
    });
  }
});

describe("server-only modules", () => {
  it("src/server/jobs and src/server/queries never become client-callable actions", () => {
    const offenders: string[] = [];
    for (const dir of ["src/server/jobs", "src/server/queries"]) {
      for (const f of fs.readdirSync(dir)) {
        if (/^\s*["']use server["'];?\s*$/m.test(fs.readFileSync(path.join(dir, f), "utf8"))) offenders.push(`${dir}/${f}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("server actions: client-supplied organization id", () => {
  it("no new action takes organizationId/orgId as a parameter", () => {
    const withParam = actions.filter(takesOrgIdParam).map(key);
    expect(withParam.filter((k) => !ORG_ID_PARAM_KNOWN.has(k))).toEqual([]);
  });

  it("known list has no stale entries (shrink it when fixed)", () => {
    const withParam = new Set(actions.filter(takesOrgIdParam).map(key));
    expect([...ORG_ID_PARAM_KNOWN].filter((k) => !withParam.has(k))).toEqual([]);
  });
});

describe("server actions: internal error text (CODE-002)", () => {
  // Typed errors whose message is written for the user (Mongolian) may be returned as-is.
  const USER_FACING_ERROR = /instanceof\s+(?:AuthError|\w+GuardError|\w+ConflictError)\b/;

  it("no action returns err.message / error.message to the user (use actionErrorMessage)", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { walk(p); continue; }
        if (!/\.tsx?$/.test(e.name) || /\.test\.tsx?$/.test(e.name)) continue;
        const lines = fs.readFileSync(p, "utf8").split(/\r?\n/);
        // A caught error's text: err.message, err?.message, (err as Error).message, cause.message, String(err).
        const ERR_TEXT =
          /(?:\b(?:err|e|error|ex|cause)\??|\(\s*(?:err|e|error|ex)\s+as\s+\w+\s*\))\.message\b|\bString\(\s*(?:err|e|error|ex)\s*\)/;
        // variables holding it, e.g. `const msg = err instanceof Error ? err.message : ""`
        const msgVars = new Set<string>();
        for (const l of lines) {
          const m = /\b(?:const|let)\s+(\w+)\s*=\s*(.*)$/.exec(l);
          if (m && ERR_TEXT.test(m[2])) msgVars.add(m[1]);
        }
        lines.forEach((l, i) => {
          if (/^\s*(\/\/|\*)/.test(l) || USER_FACING_ERROR.test(l)) return;
          // `error:` / `message:` on this line, or the value continuing on the next line
          const field = /\b(?:error|message)\s*:\s*(.*)$/.exec(l);
          if (!field) return;
          const value = field[1].trim() === "" ? (lines[i + 1] ?? "") : field[1];
          const direct = ERR_TEXT.test(value);
          const viaVar = [...msgVars].some((v) => new RegExp(`^\\s*${v}\\b`).test(value));
          if (direct || viaVar) hits.push(`${p}:${i + 1}`);
        });
      }
    };
    walk("src/server/actions");
    walk("src/app/api");
    expect(hits).toEqual([]);
  });
});

describe("quiz practice actions (SEC-006)", () => {
  it("practice actions that take an attemptId refuse non-practice quizzes", () => {
    const practice = actions.filter((a) => a.file.endsWith("quiz-practice.ts") && /\battemptId\b/.test(a.params));
    expect(practice.map((a) => a.name).sort()).toEqual(["finishPracticeAttempt", "submitPracticeAnswer"]);
    for (const a of practice) expect(a.body, a.name).toMatch(/\.mode !== "practice"/);
  });
});

describe("HTML sanitizer config (DEP-003)", () => {
  it("dompurify vulnerable modes stay off (SAFE_FOR_TEMPLATES / IN_PLACE / RETURN_DOM*)", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          const code = fs.readFileSync(p, "utf8").split(/\r?\n/).filter((l) => !/^\s*(\/\/|\*)/.test(l)).join("\n");
          if (/\b(?:SAFE_FOR_TEMPLATES|IN_PLACE|RETURN_DOM\w*)\s*:/.test(code)) hits.push(p);
        }
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });
});

describe("styling", () => {
  it("no arbitrary color values in class names (bg-[hsl(...)], text-[#...])", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(tsx?|css)$/.test(e.name)) {
          const src = fs.readFileSync(p, "utf8");
          for (const m of src.matchAll(/[\w:-]+-\[(?:hsl|rgb|oklch|#)[^\]]*\]/g)) hits.push(`${p}: ${m[0]}`);
        }
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });
});

describe("audit coverage (Q-61 / AUD-001)", () => {
  // Q-61 "must log": org/user/structure administration, rights, passwords, deletions, employment.
  const REQUIRED = [
    "organizations#createOrganization", "organizations#updateOrganization", "organizations#toggleOrganizationActive",
    "organization-modules#setOrganizationModule",
    "users#createUser", "users#updateUser", "users#toggleUserActive", "users#resetUserPassword",
    "employees#createEmployee", "employees#updateEmployee", "employees#toggleEmployeeActive",
    "change-password#forceChangePassword", "change-password#changeMyPassword",
    "roles#createRole", "roles#updateRole", "roles#deleteRole", "roles#setRolePermissions",
    "roles#assignRoleToUser", "roles#removeRoleFromUser",
    "org-units#createOrgUnit", "org-units#updateOrgUnit", "org-units#toggleOrgUnitActive",
    "org-units#moveOrgUnit", "org-units#deleteOrgUnit",
    "positions#createPosition", "positions#updatePosition", "positions#deletePosition",
    "unit-types#createUnitType", "unit-types#updateUnitType", "unit-types#deleteUnitType",
    "unit-types#toggleUnitTypeActive",
    "assignments#addAssignment", "assignments#removeAssignment", "assignments#setPrimaryAssignment",
    "employee-employment#terminateEmployment", "employee-employment#changePositionAppointment",
    "employee-employment#deleteAppointment", "employee-employment#deleteEmploymentHistory",
  ];
  // Phase 4.3 closed every gap — a new required action without writeAuditLog fails here.
  const MISSING_BASELINE = new Set<string>([]);

  it("every required action exists and writes an audit log (baseline gaps only)", () => {
    const missing: string[] = [];
    for (const k of REQUIRED) {
      const a = byKey.get(`${k.split("#")[0]}.ts#${k.split("#")[1]}`);
      expect(a, `action not found: ${k}`).toBeDefined();
      if (!/\bwriteAuditLog\(/.test(a!.body)) missing.push(k);
    }
    expect(missing.filter((k) => !MISSING_BASELINE.has(k))).toEqual([]);
    // fixed gaps must leave the baseline (keeps it honest)
    expect([...MISSING_BASELINE].filter((k) => !missing.includes(k))).toEqual([]);
  });
});

describe("notifications (Q-60 / NOTIF-002)", () => {
  it("one path: no awaited notify(), no direct insert into notifications outside src/lib/notify.ts", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          if (p.split(path.sep).join("/") === "src/lib/notify.ts") continue;
          const src = fs.readFileSync(p, "utf8");
          for (const m of src.matchAll(/\bawait\s+notify(?:System)?\(|\.insert\(\s*notifications\s*\)/g)) hits.push(`${p}: ${m[0]}`);
        }
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });
});

describe("raw SQL parameters (CW-001 class)", () => {
  // postgres-js rejects a JS Date as an untyped sql`` parameter (500 at runtime). Pass
  // `x.toISOString()` with a ::timestamptz cast, or use drizzle operators (eq/gt/…) instead.
  const KNOWN = new Set<string>(); // CW-001 / WS-001 fixed in 4.7 — keep empty

  it("no bare Date-like variable interpolated into sql`` templates", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          const src = fs.readFileSync(p, "utf8");
          for (const m of src.matchAll(/\bsql`([^`]*)`/g)) {
            // bare identifiers only — `table.column` references are fine
            for (const x of m[1].matchAll(/\$\{\s*(now|new Date\([^}]*\)|[A-Za-z_]\w*(?:At|Date|Time))\s*\}/g)) {
              hits.push(`${p.split(path.sep).join("/")} ${x[0]}`);
            }
          }
        }
      }
    };
    walk("src");
    expect(hits.filter((h) => !KNOWN.has(h))).toEqual([]);
    expect([...KNOWN].filter((k) => !hits.includes(k))).toEqual([]);
  });
});

describe("dates (Q-50)", () => {
  it("no UTC 'today' via new Date().toISOString() — use ubToday() from @/lib/utils/tz", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          const src = fs.readFileSync(p, "utf8");
          for (const m of src.matchAll(/new Date\(\)\.toISOString\(\)\.(?:slice|substring|split)\(/g)) hits.push(`${p}: ${m[0]}`);
        }
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });
});

describe("pages: permission denial is /forbidden, not a 500 (SEC-002 / SEC-003 / 3.6)", () => {
  const ROOT = "src/app/(app)/(guarded)";
  const pages: { route: string; file: string; src: string }[] = [];
  const walkPages = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walkPages(p);
      else if (e.name === "page.tsx") {
        // URL path: route groups such as RM-15's "(index)" are not part of it.
        const route = "/" + path.relative(ROOT, dir).split(path.sep).filter((seg) => !/^\(.*\)$/.test(seg)).join("/");
        pages.push({ route: route === "/" ? "/" : route, file: p, src: fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n") });
      }
    }
  };
  walkPages(ROOT);

  it("finds the guarded pages", () => {
    expect(pages.length).toBeGreaterThan(80); // sanity: the walk works (PHASE6 merged ~25 pages into tabs)
  });

  it("no bare `await requirePermission(...)` in a page (wrap in guard(), try/catch or .catch)", () => {
    const hits: string[] = [];
    for (const { file, src } of pages) {
      const lines = src.split("\n");
      lines.forEach((l, i) => {
        if (!/\bawait\s+require(?:Any)?Permission\(/.test(l) || /\.catch\(/.test(l)) return;
        const prev = lines.slice(0, i).reverse().find((x) => x.trim() !== "") ?? "";
        if (!/\btry\s*\{\s*$/.test(prev)) hits.push(`${file}:${i + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it("Promise.all never mixes guard() members with unguarded ones (a sibling's AuthError wins the race)", () => {
    const hits: string[] = [];
    for (const { file, src } of pages) {
      for (const m of src.matchAll(/Promise\.all\(\[\n([\s\S]*?)\n\s*\]\)/g)) {
        const members = m[1].split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//"));
        const guarded = members.filter((l) => l.startsWith("guard("));
        if (guarded.length > 0 && guarded.length < members.length) hits.push(`${file}: ${members.find((l) => !l.startsWith("guard("))}`);
      }
    }
    expect(hits).toEqual([]);
  });

  // Admin pages reachable by URL: the page itself must require the action's permission (ORG-007).
  const ADMIN_PAGES: Record<string, string> = {
    "/organizations/[id]/edit": "organizations:update",
    "/positions/new": "positions:create",
    "/positions/[id]/edit": "positions:update",
    "/roles/new": "roles:create",
    "/roles/[id]/edit": "roles:update",
    "/units/new": "units:create",
    "/units/[id]/edit": "units:update",
    "/units/types/new": "unit-types:create",
    "/units/types/[id]/edit": "unit-types:update",
    "/users/new": "users:create",
    "/users/[id]/edit": "users:update",
    "/hr/new": "hr:write",
  };
  for (const [route, key] of Object.entries(ADMIN_PAGES)) {
    it(`${route} requires ${key} via guard()`, () => {
      const page = pages.find((p) => p.route === route);
      expect(page, route).toBeDefined();
      expect(page!.src).toContain(`guard(requirePermission("${key}"))`);
    });
  }

  it("segments with loading.tsx check permission in a layout, outside the Suspense boundary (QUIZ-010)", () => {
    // Open to every signed-in user (self scope); only a ?unitId outside the caller's scope is denied,
    // which a layout cannot see (no searchParams) — that one case still redirects mid-stream.
    // RM-15: module pages whose default tab is open to every signed-in user — restricted tabs are only
    // reachable when visible (resolveTab), so their in-page guard()/redirect never fires for a normal visit.
    const OPEN: Record<string, string> = {
      "/briefings/report": "self-scope report",
      "/announcements": "read tab open; manage tab only when visible",
      "/dashboard": "open to everyone; permissions only pick the «Танаас хүлээж буй» rows",
      "/evaluations": "non-managers get an empty list (ok:false), never a redirect",
      "/files": "repository open (requireSession); admin actions gated in UI + actions",
      "/kpi": "«Миний KPI» open; report/manage tabs only when visible",
      "/leave": "own leave open; HR/read/rules tabs only when visible; out-of-scope ?unitId (rules) still mid-stream",
      "/meetings": "own assignments open; manage/report tabs only when visible",
      "/okr": "own OKR open; manage gated in page",
      "/plans": "«Миний зорилтууд» open; plans/review tabs only when visible (RM-01a)",
      "/requests": "service requests open to every employee",
      "/surveys": "take tab open; manage tab only when visible",
      "/tasks": "own tasks open; assigned/unit tabs only when visible",
    };
    const missing: string[] = [];
    for (const { route, file, src } of pages) {
      const dir = path.dirname(file);
      // 9.4: a loading.tsx in ANY ancestor segment (up to the guarded root) wraps this page in Suspense too.
      let hasLoading = false;
      for (let d = dir; d.length >= ROOT.length; d = path.dirname(d)) {
        if (fs.existsSync(path.join(d, "loading.tsx"))) { hasLoading = true; break; }
      }
      if (!hasLoading || route in OPEN) continue;
      if (!/redirect\("\/forbidden"\)|guard\(|getMyPermissions\(\)/.test(src)) continue;
      const layout = path.join(dir, "layout.tsx");
      if (!fs.existsSync(layout) || !/guard\(require(?:Any)?Permission/.test(fs.readFileSync(layout, "utf8"))) missing.push(dir);
    }
    expect(missing).toEqual([]);
  });

  it("nothing under a loading.tsx calls notFound() — it would stream a 200 instead of 404 (9.4 / D-51)", () => {
    // Every file in a segment that has (or inherits) a loading.tsx: the page, its _components, helpers.
    const offenders: string[] = [];
    const loadingDirs: string[] = [];
    (function find(d: string) {
      if (fs.existsSync(path.join(d, "loading.tsx"))) { loadingDirs.push(d); return; }
      for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) find(path.join(d, e.name));
    })(ROOT);
    // RM-15: an "(index)" list page imports the module's ../_components — scan those too.
    const roots = loadingDirs.flatMap((dir) =>
      path.basename(dir) === "(index)" ? [dir, path.join(path.dirname(dir), "_components")] : [dir],
    ).filter((d) => fs.existsSync(d));
    for (const dir of roots) {
      (function walk(d: string) {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, e.name);
          if (e.isDirectory()) walk(p);
          else if (/\.tsx?$/.test(e.name) && /\bnotFound\(\)/.test(fs.readFileSync(p, "utf8"))) offenders.push(p);
        }
      })(dir);
    }
    expect(loadingDirs.length).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  });

  it("the guarded area has a Mongolian error boundary", () => {
    // 9.4: every error.tsx renders the shared ErrorScreen (Mongolian copy, digest only).
    for (const f of [path.join(ROOT, "error.tsx"), "src/app/(app)/error.tsx", "src/app/error.tsx", "src/app/global-error.tsx"]) {
      expect(fs.readFileSync(f, "utf8"), f).toMatch(/<ErrorScreen\b/);
    }
    const src = fs.readFileSync("src/components/shared/ErrorScreen.tsx", "utf8");
    expect(src).toMatch(/алдаа гарлаа/);
    expect(src).not.toMatch(/error\.message/);
  });
});

// Phase 9.3 / D-48: modals go through Radix Dialog (ModalFrame / ConfirmDialog / ui/dialog / Sheet) —
// Escape, focus trap, focus return and an accessible name. A hand-made `fixed inset-0` overlay is only
// allowed for full-screen views that are not dialogs.
const NOT_A_MODAL = [
  "src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/QuestionView.tsx", // live quiz stage
  "src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/QuestionResultView.tsx",
  "src/app/(app)/(guarded)/feed/_components/MediaViewer.tsx", // media viewer (own Escape/arrow keys)
  "src/app/(app)/(guarded)/chat/_components/MessageArea.tsx", // image lightbox
  "src/components/chat/MiniChatWindow.tsx", // image lightbox
  "src/components/chat/ChatListPanel.tsx", // click-away layer for the side panel
  "src/app/(app)/(guarded)/quiz/[id]/take/_components/QuizTakeClient.tsx", // non-dismissable "time is up" alertdialog while auto-submitting
];

describe("modals use Radix Dialog (D-48)", () => {
  it("no hand-made full-screen overlay outside the allow-list", () => {
    // Line level (a file that also uses a Radix dialog is NOT exempt); class order does not matter.
    // Allowed: the Radix overlay itself (a line naming *Overlay) and the ui/ primitives.
    const FULLSCREEN = /className=["'`{][^"'`]*(?:\bfixed\b[^"'`]*\binset-0\b|\binset-0\b[^"'`]*\bfixed\b)/;
    const offenders: string[] = [];
    let seen = 0;
    (function walk(d: string) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".tsx")) {
          const f = p.split(path.sep).join("/");
          if (f.startsWith("src/components/ui/")) continue;
          const lines = fs.readFileSync(p, "utf8").split(/\r?\n/);
          lines.forEach((line, i) => {
            if (!FULLSCREEN.test(line)) return;
            seen++;
            if (/Overlay\b/.test(line) || NOT_A_MODAL.includes(f)) return;
            offenders.push(`${f}:${i + 1}`);
          });
        }
      }
    })("src");
    expect(seen).toBeGreaterThan(5); // the regex still finds the allowed overlays
    expect(offenders).toEqual([]);
  });
});

// RM-15: a client component is rendered on the server (Node, full ICU) and hydrated in the browser
// (Chromium without Mongolian ICU data: "2026 M12 10", "-5 min"). Intl date / relative-time formatting
// there gives different text → hydration error → React re-renders the boundary and drops client state
// (an open dialog). Use src/lib/utils/format.ts (formatDate / formatDateTime) or src/lib/format-time.ts.
describe("client components format dates without Intl (RM-15)", () => {
  it("no Intl.DateTimeFormat / RelativeTimeFormat / toLocaleDateString / toLocaleTimeString in 'use client' files", () => {
    const offenders: string[] = [];
    (function walk(d: string) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          const src = fs.readFileSync(p, "utf8");
          if (!/^\s*["']use client["']/.test(src)) continue;
          if (/Intl\.(DateTimeFormat|RelativeTimeFormat)\(|\.toLocale(DateString|TimeString)\(/.test(src)) offenders.push(p);
        }
      }
    })("src");
    expect(offenders).toEqual([]);
  });
});
