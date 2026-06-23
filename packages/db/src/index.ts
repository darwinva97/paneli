// @paneli/db — schema y tipos. La conexión concreta la inyecta el adaptador de
// Database (ver packages/core ports + docs/07): Neon, Supabase, Postgres en VPS…
export * from "./schema";
export * from "./client";
export * from "./client-neon";
export * from "./repos";
import * as schema from "./schema";
export { schema };
