// @paneli/control-plane — API multi-tenant (Hono). El entrypoint del runtime
// (Workers/Vercel/Node) hará el wiring real de DB/auth y montará createApp.
export * from "./app";
export * from "./scope";
export * from "./context";
