// Local quality gate (no remote CI yet — D-15): typecheck → lint → unit → build [→ e2e].
// Usage: node scripts/verify.mjs [--e2e] [--skip-build]
// Build/e2e run through with-dev-env.mjs so they never pick up .env.production.
import { spawnSync } from "node:child_process";

const args = new Set(process.argv.slice(2));
const steps = [
  ["typecheck", "npx tsc --noEmit"],
  ["lint", "npx eslint ."],
  ["unit", "npx vitest run"],
];
if (!args.has("--skip-build")) steps.push(["build", "node scripts/with-dev-env.mjs npx next build --turbopack"]);
if (args.has("--e2e")) steps.push(["e2e", "node scripts/with-dev-env.mjs npx playwright test --project=guard"]);

const results = [];
for (const [name, cmd] of steps) {
  console.log(`\n▶ ${name}: ${cmd}`);
  const t = Date.now();
  const r = spawnSync(cmd, { stdio: "inherit", shell: true });
  const ok = r.status === 0;
  results.push({ name, ok, secs: Math.round((Date.now() - t) / 1000) });
  if (!ok) break;
}

console.log("\n── verify ──");
for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name} (${r.secs}s)`);
process.exit(results.every((r) => r.ok) && results.length === steps.length ? 0 : 1);
