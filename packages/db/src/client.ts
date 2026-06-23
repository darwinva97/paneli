/**
 * Adaptador Postgres del puerto Database (docs/07, D-009: Postgres-first).
 * node-postgres conecta a Neon/Supabase/VPS por cadena de conexión. Para Workers
 * se puede añadir otro adaptador (neon-serverless) con la misma forma.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export function createPostgresDb(connectionString: string) {
  const pool = new Pool({ connectionString });
  return drizzle(pool, { schema });
}

export type Db = ReturnType<typeof createPostgresDb>;
