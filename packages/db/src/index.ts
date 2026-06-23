// @paneli/db — schema y tipos. La conexión concreta la inyecta el adaptador de
// Database (ver packages/core ports + docs/07): Neon, Supabase, Postgres en VPS…
export * from "./schema.js";
import * as schema from "./schema.js";
export { schema };
