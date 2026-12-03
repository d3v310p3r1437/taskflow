/**
 * Break-glass password reset for one account, run by an operator on the server (e.g. the only
 * super-admin forgot the password — the in-app reset cannot target a super-admin, SEC-005).
 *
 *   npx tsx scripts/reset-password.ts --email admin@example.mn                 dry run: who would be reset
 *   ALLOW_PROD_WRITE=1 npx tsx scripts/reset-password.ts --email … --apply     reset (production needs the flag)
 *
 * On --apply: generates a random temporary password, prints it ONCE to this terminal (it is not
 * stored or logged anywhere else), stores only its hash, forces a change at the next sign-in, lifts a
 * lockout, revokes the account's sessions and writes an audit row (without the password).
 * Same effect as the in-app «Нууц үг шинэчлэх» (resetUserPassword). Owner connection (DATABASE_URL).
 */
import "dotenv/config";
import { randomInt } from "node:crypto";
import postgres from "postgres";
import { hashPassword } from "better-auth/crypto";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const email = (args.includes("--email") ? args[args.indexOf("--email") + 1] : "")?.trim().toLowerCase();
if (!email || !email.includes("@")) {
  console.error("usage: npx tsx scripts/reset-password.ts --email <address> [--apply]");
  process.exit(1);
}

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
if (isProd && apply && process.env.ALLOW_PROD_WRITE !== "1") {
  console.error("refusing: production DB (--apply needs ALLOW_PROD_WRITE=1)");
  process.exit(1);
}

/** Same alphabet/rules as the in-app generator (no look-alike characters). */
function tempPassword(length = 14): string {
  const lower = "abcdefghijkmnpqrstuvwxyz", upper = "ABCDEFGHJKLMNPQRSTUVWXYZ", digits = "23456789";
  const all = lower + upper + digits;
  const pick = (s: string) => s[randomInt(s.length)];
  const chars = [pick(lower), pick(upper), pick(digits)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

async function main() {
const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
try {
  const found = await sql<{ id: string; organization_id: string | null; last_name: string; first_name: string; is_active: boolean; locked_until: Date | null; roles: string | null }[]>`
    select u.id, u.organization_id, u.last_name, u.first_name, u.is_active, u.locked_until,
           (select string_agg(r.name, ', ') from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id) as roles
    from users u where lower(u.email) = ${email}`;
  if (found.length !== 1) {
    console.error(found.length === 0 ? "not found: no user with that email" : "ambiguous: more than one user with that email");
    process.exit(1);
  }
  const u = found[0];
  const [cred] = await sql`select id from accounts where user_id = ${u.id} and provider_id = 'credential'`;
  console.log(`user: ${u.last_name} ${u.first_name} <${email}>  roles: ${u.roles ?? "-"}  active: ${u.is_active}  locked: ${u.locked_until ? "yes" : "no"}  credential: ${cred ? "yes" : "NO"}`);
  if (!cred) { console.error("this account has no email/password credential — nothing to reset"); process.exit(1); }
  if (!u.is_active) console.warn("warning: the account is deactivated — it still cannot sign in after the reset");

  if (!apply) {
    console.log("\ndry run — nothing changed. Re-run with --apply to reset.");
  } else {
    const pw = tempPassword();
    const hash = await hashPassword(pw);
    await sql.begin(async (tx) => {
      await tx`update accounts set password = ${hash}, updated_at = now() where user_id = ${u.id} and provider_id = 'credential'`;
      await tx`update users set must_change_password = true, failed_login_count = 0, locked_until = null, updated_at = now() where id = ${u.id}`;
      await tx`delete from sessions where user_id = ${u.id}`;
      await tx`insert into audit_logs (organization_id, actor_user_id, actor_name, action, target_type, target_id, target_label, summary, metadata)
               values (${u.organization_id}, null, 'scripts/reset-password.ts', 'user.password_reset', 'user', ${u.id},
                       ${`${u.last_name} ${u.first_name}`}, ${`"${u.last_name} ${u.first_name}"-н нууц үгийг серверийн скриптээр шинэчлэв`},
                       ${sql.json({ generated: true, via: "cli" })})`;
    });
    console.log("\nDone. Temporary password (shown once — sign in and you will be asked to set a new one):\n");
    console.log(`    ${pw}\n`);
  }
} finally {
  await sql.end();
}
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
