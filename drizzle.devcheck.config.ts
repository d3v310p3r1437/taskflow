import base from "./drizzle.config";
// Dev only: the dev DB has the pg_stat_statements extension (8.0 measurements) in public.
export default { ...base, tablesFilter: ["!pg_stat_statements", "!pg_stat_statements_info"] };
