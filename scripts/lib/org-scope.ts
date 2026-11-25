/**
 * BADGE-005: one-off backfills must say which organizations they touch.
 *   --org=<uuid>   only that organization
 *   --all-orgs     every organization (explicit opt-in)
 * Anything else prints usage and exits 1, so a stray re-run can't silently rewrite all tenants.
 */
export function orgScopeFromArgs(argv: string[], usage: string): { orgId: string | null } {
  const org = argv.find((a) => a.startsWith("--org="))?.slice("--org=".length);
  const all = argv.includes("--all-orgs");
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if ((org && all) || (!org && !all) || (org && !uuid.test(org))) {
    console.error(`Usage: ${usage} (--org=<organization uuid> | --all-orgs)`);
    process.exit(1);
  }
  return { orgId: org ?? null };
}
