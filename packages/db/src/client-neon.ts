/**
 * Adaptador Neon serverless del puerto Database — para Cloudflare Workers (donde
 * node-postgres/TCP no corre; Neon usa HTTP). Mismo schema; devuelve el mismo
 * tipo `Db` (la API de queries de drizzle-pg es idéntica entre adaptadores).
 */
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "./schema";
import type { Db } from "./client";

export function createNeonDb(connectionString: string): Db {
  return drizzle(neon(connectionString), { schema }) as unknown as Db;
}
