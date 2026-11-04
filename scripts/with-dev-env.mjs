// Runs a command with .env values injected into process.env (process env beats
// .env.production in Next.js), so build/start target the isolated dev DB.
// Usage: node scripts/with-dev-env.mjs <cmd> [args...]   (run from repo root)
import fs from "node:fs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(process.cwd() + "/package.json");
const dotenv = require("dotenv");
const vars = dotenv.parse(fs.readFileSync(".env"));
const u = new URL(vars.DATABASE_URL);
if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") {
  console.error("refusing: .env points at production DB");
  process.exit(1);
}
const [cmd, ...args] = process.argv.slice(2);
const child = spawn(cmd, args, { stdio: "inherit", shell: true, env: { ...process.env, ...vars } });
child.on("exit", (code) => process.exit(code ?? 1));
