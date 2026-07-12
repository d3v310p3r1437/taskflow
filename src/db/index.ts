import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL!;

// For migrations and one-off queries (max 1 connection)
const migrationClient = postgres(connectionString, { max: 1 });

// For the app (pooled)
const queryClient = postgres(connectionString, {
  max: 20,          // layout renders many parallel queries — default 10 is too low
  idle_timeout: 30, // drop idle connections after 30s to avoid stale ones after long uploads
  connect_timeout: 10,
});

export const db = drizzle(queryClient, { schema });
export const migrationDb = drizzle(migrationClient, { schema });
