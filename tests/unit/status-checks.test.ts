import { describe, expect, it } from "vitest";
import { getTableConfig, PgTable, PgDialect } from "drizzle-orm/pg-core";
import { is } from "drizzle-orm";
import * as schema from "@/db/schema";
import { STATUS_CHECKS } from "../../scripts/lib/status-checks";
import { statusCheckName } from "@/db/schema/_status-check";

// 8.7d (D-41): every status column listed for the production CHECK SQL has the same CHECK in the
// drizzle schema (db:push keeps it), and the CHECK lists exactly the code's allowed values.
const tables = (Object.values(schema) as unknown[]).filter((v): v is PgTable => is(v as object, PgTable));
const byName = new Map(tables.map((t) => [getTableConfig(t).name, t]));

describe("status CHECK constraints (D-41)", () => {
  it.each(STATUS_CHECKS)("%s.%s", (table, column, values) => {
    const t = byName.get(table);
    expect(t, `table ${table} not in schema`).toBeDefined();
    const name = statusCheckName(`${table}_${column}_check`, values);
    const check = getTableConfig(t!).checks.find((c) => c.name === name);
    expect(check, `${name} missing in the drizzle schema`).toBeDefined();
    const { sql } = new PgDialect().sqlToQuery(check!.value);
    expect(sql).toBe(`"${table}"."${column}" IN (${values.map((v) => `'${v}'`).join(", ")})`);
  });
});
