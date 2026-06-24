/**
 * ManagementDriver `db:web`: respalda las operaciones del panel (sitios, bases…)
 * en la tabla `resource_items` (persistencia en la propia BD, sin Nodo real).
 * Es la variante demo/"local" fiable entre isolates (a diferencia del in-memory).
 * El path real sigue siendo `agent:web` contra el agente del Nodo. docs/08, DP-E.
 */
import { and, eq } from "drizzle-orm";
import type {
  ManagementDriver, SiteOps, DatabaseOps, FileOps, DnsOps, SslOps, AppOps,
  Website, Database, FtpAccount, DnsRecord, SslCertificate, InstalledApp,
} from "@paneli/core";
import type { Db } from "./client";
import { resourceItems } from "./schema";

function siteOps(db: Db): SiteOps {
  return {
    async listSites(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "site")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as { kind?: string; ssl?: boolean };
        return { id: r.name, domain: r.name, kind: d.kind ?? "php", ssl: d.ssl ?? false } satisfies Website;
      });
    },
    async createSite(_ctx, ref, input) {
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "site", name: input.domain, data: { kind: "php", ssl: false } })
        .onConflictDoNothing();
      return { id: input.domain, domain: input.domain, kind: "php", ssl: false };
    },
    async deleteSite(_ctx, ref, siteId) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "site"), eq(resourceItems.name, siteId)));
    },
  };
}

function databaseOps(db: Db): DatabaseOps {
  return {
    async listDatabases(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "database")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as { user?: string };
        return { name: r.name, user: d.user ?? "" } satisfies Database;
      });
    },
    async createDatabase(_ctx, ref, input) {
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "database", name: input.name, data: { user: input.user } })
        .onConflictDoNothing();
      return { name: input.name, user: input.user };
    },
    async deleteDatabase(_ctx, ref, name) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "database"), eq(resourceItems.name, name)));
    },
    phpMyAdminUrl: () => "", // sin herramienta externa en modo sin-Nodo
  };
}

function fileOps(db: Db): FileOps {
  return {
    fileManagerUrl: () => "", // sin gestor externo en modo sin-Nodo
    async listFtpAccounts(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "ftp")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as { homedir?: string };
        return { username: r.name, homedir: d.homedir ?? "/" } satisfies FtpAccount;
      });
    },
    async createFtpAccount(_ctx, ref, input) {
      const homedir = input.homedir ?? "/";
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "ftp", name: input.username, data: { homedir } })
        .onConflictDoNothing();
      return { username: input.username, homedir };
    },
    async deleteFtpAccount(_ctx, ref, username) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "ftp"), eq(resourceItems.name, username)));
    },
  };
}

/** DnsOps genérico sobre `resource_items` (clave = externalRef). Reutilizado por
 *  los recursos `web` y `domain` (el editor de zona es el mismo). */
export function dbDnsOps(db: Db): DnsOps {
  return {
    async listRecords(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "dns")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as Partial<DnsRecord>;
        return {
          id: r.name,
          type: d.type ?? "A",
          name: d.name ?? "@",
          value: d.value ?? "",
          ttl: d.ttl ?? 3600,
          priority: d.priority ?? 0,
        } satisfies DnsRecord;
      });
    },
    async createRecord(_ctx, ref, i) {
      const rec: DnsRecord = {
        id: crypto.randomUUID(),
        type: i.type,
        name: i.name,
        value: i.value,
        ttl: i.ttl ?? 3600,
        priority: i.priority ?? 0,
      };
      await db.insert(resourceItems).values({
        resourceRef: ref,
        kind: "dns",
        name: rec.id,
        data: { type: rec.type, name: rec.name, value: rec.value, ttl: rec.ttl, priority: rec.priority },
      });
      return rec;
    },
    async deleteRecord(_ctx, ref, recordId) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "dns"), eq(resourceItems.name, recordId)));
    },
  };
}

function sslOps(db: Db): SslOps {
  return {
    async listCertificates(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "ssl")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as { active?: boolean; issuer?: string; expiresAt?: string };
        return {
          domain: r.name,
          active: d.active ?? true,
          issuer: d.issuer ?? "Demo CA",
          expiresAt: d.expiresAt ?? "",
        } satisfies SslCertificate;
      });
    },
    async issueCertificate(_ctx, ref, domain) {
      const cert: SslCertificate = { domain, active: true, issuer: "Demo CA", expiresAt: "" };
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "ssl", name: domain, data: { active: true, issuer: "Demo CA", expiresAt: "" } })
        .onConflictDoNothing();
      return cert;
    },
  };
}

function appOps(db: Db): AppOps {
  return {
    async listInstalled(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "app")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as Partial<InstalledApp>;
        return {
          id: r.name,
          app: d.app ?? "",
          domain: d.domain ?? "",
          version: d.version ?? "latest",
          adminUrl: d.adminUrl ?? "",
        } satisfies InstalledApp;
      });
    },
    async install(_ctx, ref, i) {
      const app: InstalledApp = { id: crypto.randomUUID(), app: i.app, domain: i.domain, version: "latest", adminUrl: "" };
      await db.insert(resourceItems).values({
        resourceRef: ref,
        kind: "app",
        name: app.id,
        data: { app: app.app, domain: app.domain, version: app.version, adminUrl: app.adminUrl },
      });
      return app;
    },
    async uninstall(_ctx, ref, id) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "app"), eq(resourceItems.name, id)));
    },
  };
}

export function dbWebManagement(db: Db): ManagementDriver {
  return {
    id: "db:web",
    serviceType: "web",
    sites: siteOps(db),
    apps: appOps(db),
    databases: databaseOps(db),
    files: fileOps(db),
    dns: dbDnsOps(db),
    ssl: sslOps(db),
  };
}
