import fs from "node:fs";
import path from "node:path";

export type ActionInfo = { file: string; name: string; line: number; params: string; body: string; guarded: boolean };

const ACTIONS_DIR = "src/server/actions";

// Guard calls (same family as docs/improvement/tools/scan.mjs, minus the loose `\w*guard\w*` match).
// Imported guard helpers follow the require*/assert*/authorize*/ensure* naming (e.g. requireReviewManager).
const GUARD =
  /\bhasPermission\(|\bgetSessionOrgId\(|auth\.api\.getSession\(|\bgetCurrentUser\(|\b(?:require|assert|authorize|ensure)[A-Z]\w*\(/;

/** Body of a top-level function: from its header to the first line that is exactly `}`. */
function functionBody(src: string, idx: number): string {
  const m = /\r?\n\}[ \t]*(?:\r?\n|$)/.exec(src.slice(idx));
  return m ? src.slice(idx, idx + m.index + m[0].length) : src.slice(idx);
}

/**
 * Every exported async function in a "use server" module (Next registers each as a client-callable action).
 * `guarded` = calls a guard directly, or delegates to a same-file function that does (one hop+, to a fixpoint).
 */
export function listServerActions(): ActionInfo[] {
  const out: ActionInfo[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!/\.tsx?$/.test(e.name)) continue;
      const src = fs.readFileSync(p, "utf8");
      if (!/^\s*["']use server["']/m.test(src)) continue;

      const fns = new Map<string, { exported: boolean; params: string; body: string; line: number }>();
      for (const m of src.matchAll(/^(export\s+)?async\s+function\s+(\w+)\s*\(([^)]*)\)/gm)) {
        fns.set(m[2], {
          exported: !!m[1],
          params: m[3],
          body: functionBody(src, m.index!),
          line: src.slice(0, m.index!).split("\n").length,
        });
      }
      const guarded = new Set([...fns].filter(([, f]) => GUARD.test(f.body)).map(([n]) => n));
      for (let changed = true; changed; ) {
        changed = false;
        for (const [n, f] of fns) {
          if (guarded.has(n)) continue;
          if ([...guarded].some((g) => new RegExp(`\\b${g}\\(`).test(f.body))) { guarded.add(n); changed = true; }
        }
      }
      for (const [name, f] of fns) {
        if (!f.exported) continue;
        out.push({ file: p.split(path.sep).join("/"), name, line: f.line, params: f.params, body: f.body, guarded: guarded.has(name) });
      }
    }
  };
  walk(ACTIONS_DIR);
  return out;
}

export const takesOrgIdParam = (a: ActionInfo) => /\b(?:organizationId|orgId)\s*[:?]/.test(a.params);
