/**
 * Schema Paneli — Postgres (Drizzle). Ver docs/01 (modelo) y docs/03 (comercial).
 * Postgres-first por portabilidad (Neon/Supabase/VPS), D-009.
 *
 * ⚠️ Borrador de Fase 1: sin verificar aún (falta toolchain pnpm/tsc en el entorno).
 */

import {
  pgTable, pgEnum, uuid, text, integer, boolean, timestamp, jsonb, numeric, primaryKey,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// ── Enums ─────────────────────────────────────────────────────────────────────
export const tenantKind = pgEnum("tenant_kind", ["owner", "reseller"]);
export const memberRole = pgEnum("member_role", ["owner_admin", "reseller_admin", "staff", "customer"]);
export const providerCategory = pgEnum("provider_category", ["compute", "managed"]);
export const billingCycle = pgEnum("billing_cycle", ["monthly", "yearly", "one_time"]);
export const planVisibility = pgEnum("plan_visibility", ["public", "private"]);
export const subStatus = pgEnum("sub_status", ["pending", "active", "trialing", "past_due", "suspended", "cancelled"]);
export const resourceStatus = pgEnum("resource_status", ["provisioning", "active", "suspended", "error", "deleting"]);
export const invoiceStatus = pgEnum("invoice_status", ["draft", "open", "paid", "void", "uncollectible"]);
export const catalogType = pgEnum("catalog_type", ["app", "theme", "addon"]);
export const catalogVisibility = pgEnum("catalog_visibility", ["public", "reseller_private", "owner_private"]);

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const money = (name: string) => numeric(name, { precision: 12, scale: 2 });

// ── Tenencia ────────────────────────────────────────────────────────────────
export const tenants = pgTable("tenants", {
  id: id(),
  parentId: uuid("parent_id").references((): AnyPgColumn => tenants.id, { onDelete: "set null" }),
  kind: tenantKind("kind").notNull(),
  name: text("name").notNull(),
  status: text("status").notNull().default("active"),
  createdAt: createdAt(),
});

const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// Usuarios — schema de better-auth (modelo `user`) + campos del plugin admin.
// Se pasa al drizzleAdapter como `user`. Tabla "users" para no romper FKs previas.
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  // plugin admin:
  role: text("role"),
  banned: boolean("banned"),
  banReason: text("ban_reason"),
  banExpires: timestamp("ban_expires", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  impersonatedBy: text("impersonated_by"), // plugin admin
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const memberships = pgTable("memberships", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: memberRole("role").notNull(),
  createdAt: createdAt(),
});

// Invitaciones: un owner/reseller invita por email; al registrarse con ese email,
// el bootstrap une al usuario a `tenantId` con `role` (en vez de crear owner nuevo).
export const invitations = pgTable("invitations", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  role: memberRole("role").notNull(),
  email: text("email").notNull(),
  used: boolean("used").notNull().default(false),
  createdAt: createdAt(),
});

export const brands = pgTable("brands", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  panelDomain: text("panel_domain").unique(),
  displayName: text("display_name").notNull(),
  logoUrl: text("logo_url"),
  themeId: text("theme_id"),
  colors: jsonb("colors"),
  supportEmail: text("support_email"),
  legalName: text("legal_name"),
  locale: text("locale").notNull().default("es"),
});

export const paymentGateways = pgTable("payment_gateways", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // culqi | stripe | mercadopago | paypal | manual
  credentials: text("credentials").notNull(), // cifradas
  isDefault: boolean("is_default").notNull().default(false),
  currency: text("currency").notNull().default("PEN"),
});

// ── Infra ─────────────────────────────────────────────────────────────────────
export const providers = pgTable("providers", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  category: providerCategory("category").notNull(),
  kind: text("kind").notNull(), // hetzner|vultr|… | neon|upstash|r2|s3|…
  credentials: text("credentials").notNull(), // cifradas
  config: jsonb("config"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const nodes = pgTable("nodes", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  providerId: uuid("provider_id").references(() => providers.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  region: text("region"),
  ipPublic: text("ip_public"),
  agentUrl: text("agent_url"),
  agentToken: text("agent_token"),
  status: text("status").notNull().default("provisioning"),
  diskGbTotal: integer("disk_gb_total"),
  ramMbTotal: integer("ram_mb_total"),
  lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const nodeCapabilities = pgTable("node_capabilities", {
  nodeId: uuid("node_id").notNull().references(() => nodes.id, { onDelete: "cascade" }),
  serviceType: text("service_type").notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.nodeId, t.serviceType] }) }));

// ── Comercial ──────────────────────────────────────────────────────────────────
export const plans = pgTable("plans", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  price: money("price").notNull(),
  currency: text("currency").notNull().default("PEN"),
  billingCycle: billingCycle("billing_cycle").notNull().default("monthly"),
  trialDays: integer("trial_days").notNull().default(0),
  visibility: planVisibility("visibility").notNull().default("public"),
  resellable: boolean("resellable").notNull().default(false),
  wholesalePrice: money("wholesale_price"),
  status: text("status").notNull().default("active"),
  createdAt: createdAt(),
});

export const planEntitlements = pgTable("plan_entitlements", {
  id: id(),
  planId: uuid("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
  serviceType: text("service_type").notNull(),
  limits: jsonb("limits").notNull(), // { sites: 10, diskMb: 20000, … }
});

export const addons = pgTable("addons", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  serviceType: text("service_type").notNull(),
  limitsDelta: jsonb("limits_delta").notNull(),
  price: money("price").notNull(),
  currency: text("currency").notNull().default("PEN"),
  billingCycle: billingCycle("billing_cycle").notNull().default("monthly"),
  recurring: boolean("recurring").notNull().default(true),
});

export const subscriptions = pgTable("subscriptions", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }), // vendedor
  customerId: text("customer_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  planId: uuid("plan_id").notNull().references(() => plans.id),
  status: subStatus("status").notNull().default("pending"),
  currentPeriodStart: timestamp("current_period_start", { withTimezone: true }),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  trialEnd: timestamp("trial_end", { withTimezone: true }),
  gatewayRef: text("gateway_ref"),
  createdAt: createdAt(),
});

export const subscriptionAddons = pgTable("subscription_addons", {
  subscriptionId: uuid("subscription_id").notNull().references(() => subscriptions.id, { onDelete: "cascade" }),
  addonId: uuid("addon_id").notNull().references(() => addons.id),
  qty: integer("qty").notNull().default(1),
}, (t) => ({ pk: primaryKey({ columns: [t.subscriptionId, t.addonId] }) }));

// Límites efectivos materializados (plan + complementos).
export const subscriptionEntitlements = pgTable("subscription_entitlements", {
  subscriptionId: uuid("subscription_id").notNull().references(() => subscriptions.id, { onDelete: "cascade" }),
  serviceType: text("service_type").notNull(),
  effectiveLimits: jsonb("effective_limits").notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.subscriptionId, t.serviceType] }) }));

// ── Recursos (generaliza projects/databases/email_accounts) ─────────────────────
export const resources = pgTable("resources", {
  id: id(),
  subscriptionId: uuid("subscription_id").notNull().references(() => subscriptions.id, { onDelete: "cascade" }),
  serviceType: text("service_type").notNull(),
  nodeId: uuid("node_id").references(() => nodes.id, { onDelete: "set null" }),         // driver agent
  providerId: uuid("provider_id").references(() => providers.id, { onDelete: "set null" }), // driver managed
  driver: text("driver").notNull(), // agent:web | managed:r2 | …
  status: resourceStatus("status").notNull().default("provisioning"),
  config: jsonb("config"),
  externalRef: text("external_ref"),
  secretRef: text("secret_ref"), // credenciales cifradas
  createdAt: createdAt(),
});

// Items operacionales de un Recurso (sitios, bases, registros DNS, …): lo que el
// cliente crea DENTRO de su cuenta (docs/08, DP-E). Clave = externalRef de la
// cuenta. Backing del ManagementDriver `db:web` (persistencia sin Nodo real).
export const resourceItems = pgTable("resource_items", {
  resourceRef: text("resource_ref").notNull(),
  kind: text("kind").notNull(), // site | database | dns | …
  name: text("name").notNull(), // dominio | nombre de base | …
  data: jsonb("data"),
  createdAt: createdAt(),
}, (t) => ({ pk: primaryKey({ columns: [t.resourceRef, t.kind, t.name] }) }));

// ── Facturación ────────────────────────────────────────────────────────────────
export const invoices = pgTable("invoices", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  subscriptionId: uuid("subscription_id").references(() => subscriptions.id, { onDelete: "set null" }),
  amount: money("amount").notNull(),
  currency: text("currency").notNull().default("PEN"),
  status: invoiceStatus("status").notNull().default("draft"),
  dueAt: timestamp("due_at", { withTimezone: true }),
  lines: jsonb("lines"),
  createdAt: createdAt(),
});

export const payments = pgTable("payments", {
  id: id(),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  gatewayId: uuid("gateway_id").references(() => paymentGateways.id, { onDelete: "set null" }),
  amount: money("amount").notNull(),
  status: text("status").notNull(),
  gatewayTxn: text("gateway_txn"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
});

// Comprobante de pago (transferencia bancaria): el cliente adjunta una foto/PDF
// (en R2, `fileKey`) contra una factura; queda `pending` hasta que un admin lo
// revisa y aprueba (→ paga la factura y aprovisiona). D-015.
export const paymentProofs = pgTable("payment_proofs", {
  id: id(),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  fileKey: text("file_key").notNull(),
  mime: text("mime").notNull(),
  sizeBytes: integer("size_bytes").notNull().default(0),
  note: text("note"),
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  createdAt: createdAt(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: text("reviewed_by"),
});

// Instrucciones de pago por tenant (datos bancarios "a qué cuenta transferir"):
// texto libre que el admin edita y el cliente ve al pagar por transferencia. D-015.
export const paymentInstructions = pgTable("payment_instructions", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  body: text("body").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Marketplace ─────────────────────────────────────────────────────────────────
export const catalogItems = pgTable("catalog_items", {
  id: id(),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }), // null = global del owner
  type: catalogType("type").notNull(),
  key: text("key").notNull(),
  displayName: text("display_name").notNull(),
  requires: jsonb("requires"), // serviceType[]
  price: money("price").notNull().default("0"),
  currency: text("currency").notNull().default("PEN"),
  visibility: catalogVisibility("visibility").notNull().default("public"),
  installDriver: text("install_driver"),
  version: text("version"),
  vendor: text("vendor"),
  revenueShare: numeric("revenue_share", { precision: 5, scale: 4 }),
});
