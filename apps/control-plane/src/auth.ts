/**
 * Auth real con better-auth: email + contraseña de entrada, plugin `admin`
 * (roles, ban, impersonation, access control) y listo para añadir proveedores
 * OAuth (socialProviders) después. Adaptador Drizzle sobre la misma DB (Neon).
 */
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import { users, session, account, verification, type Db } from "@paneli/db";

export interface AuthOptions {
  secret: string;
  baseURL: string;
  /** Hook tras crear un usuario (bootstrap de tenant/membresía). Recibe el email
   *  para poder honrar invitaciones pendientes. */
  onUserCreated?: (userId: string, email: string) => Promise<void>;
}

/** Superficie mínima que usamos del instance de better-auth (evita filtrar tipos
 *  internos de zod en la inferencia — TS2742). */
export interface AuthInstance {
  handler: (req: Request) => Promise<Response>;
  api: {
    getSession: (opts: { headers: Headers }) => Promise<{ user: { id: string } } | null>;
  };
}

export function createAuth(db: Db, opts: AuthOptions): AuthInstance {
  const auth = betterAuth({
    secret: opts.secret,
    baseURL: opts.baseURL,
    basePath: "/api/auth",
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: users, session, account, verification },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false, // (correo de verificación: cuando haya mailer)
    },
    plugins: [admin()],
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            const u = user as { id: string; email: string };
            if (opts.onUserCreated) await opts.onUserCreated(u.id, u.email);
          },
        },
      },
    },
    // socialProviders: { google: {...}, github: {...} }  ← se añaden aquí
  });
  return auth as unknown as AuthInstance;
}

export type Auth = AuthInstance;
