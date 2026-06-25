// @paneli/db — schema y tipos. La conexión concreta la inyecta el adaptador de
// Database (ver packages/core ports + docs/07): Neon, Supabase, Postgres en VPS…
export * from "./schema";
export * from "./client";
export * from "./client-neon";
export * from "./repos";
export * from "./resource-items";
export * from "./email-items";
export * from "./domain-items";
export * from "./vps-items";
export * from "./storage-items";
import * as schema from "./schema";
export { schema };
