import { describe, it, expect } from "vitest";
import {
  loginView, dashboardView, roleLabel, sitesIndexView, siteContextView,
  emailsIndexView, emailContextView, domainsIndexView, domainContextView,
  vpsIndexView, vpsContextView, storageIndexView, storageContextView,
  infraView, capacityView, plansView, invoicesView, teamView, brandView,
} from "./panel";
import { defaultStorageInfo, buildCapacityTable, DEFAULT_ASSUMPTIONS, DEFAULT_PROFILES, CATALOG_AS_OF } from "@paneli/core";

const VPS_INST = {
  hostname: "srv-1",
  ip: "203.0.113.5",
  region: "sa-east-1",
  os: "ubuntu-22.04",
  vcpu: 2,
  ramMb: 4096,
  diskGb: 80,
  power: "running",
};

describe("panel — vistas", () => {
  it("loginView tiene el formulario de email/contraseña", () => {
    const h = loginView("Paneli");
    expect(h).toContain("<form");
    expect(h).toContain('name="email"');
    expect(h).toContain('name="password"');
    expect(h).toContain("/api/auth/sign-in/email");
  });

  const COUNTS = { sites: 2, emails: 1, domains: 3, vps: 0, storage: 0 };

  it("dashboard owner: resumen por módulo + vista global de administración", () => {
    const h = dashboardView({
      brandName: "Paneli",
      role: "owner_admin",
      tenantId: "10000000-0000-0000-0000-000000000000",
      counts: COUNTS,
      scopeTenants: ["10000000-0000-0000-0000-000000000000", "20000000-0000-0000-0000-000000000000"],
      subscriptions: [{ id: "s1", tenantId: "10000000-0000-0000-0000-000000000000" }],
    });
    expect(h).toContain("Administración");
    expect(h).toContain("vista global");
    // resumen por módulo (Inicio)
    expect(h).toContain('href="/panel/sites"');
    expect(h).toContain("Accesos rápidos");
    // vista de administración (owner)
    expect(h).toContain("Tenants en tu alcance (2)");
    expect(h).toContain("Clientes / suscripciones (1)");
  });

  it("dashboard reseller usa su encabezado y nota propios", () => {
    const h = dashboardView({ brandName: "Paneli", role: "reseller_admin", tenantId: "20000000-0000-0000-0000-000000000000", counts: COUNTS, scopeTenants: ["20000000-0000-0000-0000-000000000000"], subscriptions: [] });
    expect(h).toContain("Panel de Reseller");
    expect(h).toContain("tus clientes");
    expect(h).toContain("Tenants en tu alcance (1)");
  });

  it("dashboard cliente: ve el resumen pero NO la administración de tenants", () => {
    const h = dashboardView({ brandName: "Paneli", role: "customer", tenantId: "x", counts: COUNTS, scopeTenants: ["x"], subscriptions: [] });
    expect(h).toContain("Mi panel");
    expect(h).toContain("Accesos rápidos");
    expect(h).not.toContain("Tenants en tu alcance");
  });

  it("nav: owner ve los accesos de administración (Equipo) en el menú; el customer no", () => {
    const owner = dashboardView({ brandName: "Paneli", role: "owner_admin", tenantId: "t", counts: COUNTS, scopeTenants: ["t"], subscriptions: [] });
    expect(owner).toContain('class="navsep"'); // separador del bloque admin
    expect(owner).toContain('<a href="/panel/team">Equipo</a>'); // acceso a invitar resellers/clientes
    const customer = dashboardView({ brandName: "Paneli", role: "customer", tenantId: "x", counts: COUNTS, scopeTenants: ["x"], subscriptions: [] });
    expect(customer).not.toContain('class="navsep"');
  });

  it("roleLabel traduce los roles", () => {
    expect(roleLabel("owner_admin")).toContain("Owner");
    expect(roleLabel("reseller_admin")).toBe("Reseller");
  });
});

describe("panel — módulo Sitios web (vistas)", () => {
  it("sitesIndexView lista las cuentas y enlaza al detalle", () => {
    const h = sitesIndexView({
      brandName: "Paneli",
      role: "owner_admin",
      tenantId: "t1",
      accounts: [{ id: "r1", label: "demo-acct", status: "active" }],
    });
    expect(h).toContain("Sitios web");
    expect(h).toContain('href="/panel/sites/r1"');
    expect(h).toContain("demo-acct");
  });

  it("sitesIndexView con alcance vacío muestra el estado vacío y el botón de ejemplo", () => {
    const h = sitesIndexView({ brandName: "Paneli", role: "owner_admin", tenantId: "t1", accounts: [] });
    expect(h).toContain("No hay cuentas de hosting");
    expect(h).toContain('action="/panel/sites/sample"');
  });

  it("siteContextView muestra el sidebar contextual y la pestaña Sitios funcional", () => {
    const h = siteContextView({
      brandName: "Paneli",
      account: { id: "r1", label: "demo-acct", status: "active", externalRef: "demo-acct" },
      active: "sites",
      sites: [{ id: "s1", domain: "ejemplo.com", kind: "wordpress", ssl: true }],
    });
    expect(h).toContain("Bases de datos"); // submódulo en el sidebar contextual
    expect(h).toContain("ejemplo.com");
    expect(h).toContain('action="/panel/sites/r1/sites"'); // formulario de crear sitio
  });

  it("siteContextView: el sidebar contextual lista los submódulos (todos listos, sin 'pronto')", () => {
    const h = siteContextView({
      brandName: "Paneli",
      account: { id: "r1", label: "x", status: "active", externalRef: "x" },
      active: "panel",
      sites: [],
    });
    expect(h).toContain("Bases de datos"); // submódulo en el sidebar
    expect(h).toContain("Avanzado");
    expect(h).not.toContain("pronto"); // ya no quedan submódulos pendientes
  });

  it("siteContextView escapa el dominio (no inyecta HTML)", () => {
    const h = siteContextView({
      brandName: "Paneli",
      account: { id: "r1", label: "x", status: "active", externalRef: "x" },
      active: "sites",
      sites: [{ id: "s1", domain: "<script>x" }],
    });
    expect(h).not.toContain("<script>x");
    expect(h).toContain("&lt;script&gt;x");
  });

  it("siteContextView en ?m=databases muestra bases, formulario y deep-link a phpMyAdmin", () => {
    const h = siteContextView({
      brandName: "Paneli",
      account: { id: "r1", label: "acct", status: "active", externalRef: "acct" },
      active: "databases",
      sites: [],
      databases: [{ name: "wp", user: "wp", sizeMb: 12 }],
      phpMyAdminUrl: "https://node.test/clients/acct/phpmyadmin",
    });
    expect(h).toContain("Bases de datos (1)");
    expect(h).toContain("wp");
    expect(h).toContain('action="/panel/sites/r1/databases"'); // crear base
    expect(h).toContain("phpmyadmin"); // deep-link externo
  });

  it("siteContextView en ?m=files muestra FTP, formulario y deep-link al gestor", () => {
    const h = siteContextView({
      brandName: "Paneli",
      account: { id: "r1", label: "acct", status: "active", externalRef: "acct" },
      active: "files",
      sites: [],
      ftpAccounts: [{ username: "ftp1", homedir: "/public_html" }],
      fileManagerUrl: "https://node.test/clients/acct/files",
    });
    expect(h).toContain("Cuentas FTP (1)");
    expect(h).toContain("ftp1");
    expect(h).toContain('action="/panel/sites/r1/ftp"'); // crear FTP
    expect(h).toContain("Administrador de archivos"); // deep-link externo
  });

  it("siteContextView en ?m=dns muestra registros y formulario", () => {
    const h = siteContextView({
      brandName: "Paneli",
      account: { id: "r1", label: "a", status: "active", externalRef: "a" },
      active: "dns",
      sites: [],
      dnsRecords: [{ id: "x", type: "A", name: "@", value: "1.2.3.4", ttl: 3600, priority: 0 }],
    });
    expect(h).toContain("Registros DNS (1)");
    expect(h).toContain("1.2.3.4");
    expect(h).toContain('action="/panel/sites/r1/dns"');
  });

  it("siteContextView en ?m=ssl muestra certificados y formulario AutoSSL", () => {
    const h = siteContextView({
      brandName: "Paneli",
      account: { id: "r1", label: "a", status: "active", externalRef: "a" },
      active: "ssl",
      sites: [],
      sslCertificates: [{ domain: "a.com", active: true, issuer: "LE", expiresAt: "" }],
    });
    expect(h).toContain("Certificados SSL (1)");
    expect(h).toContain("a.com");
    expect(h).toContain('action="/panel/sites/r1/ssl"');
  });

  it("siteContextView en ?m=apps muestra el autoinstalador y las apps instaladas", () => {
    const h = siteContextView({
      brandName: "Paneli",
      account: { id: "r1", label: "a", status: "active", externalRef: "a" },
      active: "apps",
      sites: [],
      apps: [{ id: "a1", app: "wordpress", domain: "x.com", version: "6.5", adminUrl: "" }],
    });
    expect(h).toContain("Aplicaciones instaladas (1)");
    expect(h).toContain("WordPress"); // nombre del catálogo
    expect(h).toContain('action="/panel/sites/r1/apps"');
  });

  it("siteContextView con cuota: muestra used/limit y bloquea el formulario al límite", () => {
    const acc = { id: "r1", label: "a", status: "active", externalRef: "a" };
    const under = siteContextView({
      brandName: "Paneli",
      account: acc,
      active: "sites",
      sites: [{ id: "s1", domain: "a.com" }],
      siteQuota: { used: 1, limit: 3 },
    });
    expect(under).toContain("Sitios (1/3)");
    expect(under).toContain('action="/panel/sites/r1/sites"'); // formulario presente

    const full = siteContextView({
      brandName: "Paneli",
      account: acc,
      active: "sites",
      sites: [{ id: "s1", domain: "a.com" }, { id: "s2", domain: "b.com" }, { id: "s3", domain: "c.com" }],
      siteQuota: { used: 3, limit: 3 },
    });
    expect(full).toContain("Sitios (3/3)");
    expect(full).toContain("límite de tu plan");
    expect(full).not.toContain('action="/panel/sites/r1/sites"'); // formulario de crear bloqueado
  });
});

describe("panel — módulo Emails (vistas)", () => {
  it("emailsIndexView lista servicios; estado vacío con botón de ejemplo", () => {
    const full = emailsIndexView({
      brandName: "Paneli",
      role: "customer",
      tenantId: "t1",
      accounts: [{ id: "e1", label: "mail-x", status: "active" }],
    });
    expect(full).toContain("Emails");
    expect(full).toContain('href="/panel/emails/e1"');
    const empty = emailsIndexView({ brandName: "Paneli", role: "customer", tenantId: "t1", accounts: [] });
    expect(empty).toContain('action="/panel/emails/sample"');
  });

  it("emailContextView en ?m=mailboxes muestra buzones, formulario y el sidebar", () => {
    const h = emailContextView({
      brandName: "Paneli",
      account: { id: "e1", label: "mail-x", status: "active", externalRef: "mail-x" },
      active: "mailboxes",
      mailboxes: [{ address: "hola@x.com", quotaMb: 1024 }],
    });
    expect(h).toContain("Buzones (1)");
    expect(h).toContain("hola@x.com");
    expect(h).toContain('action="/panel/emails/e1/mailboxes"');
    expect(h).toContain("Reenviadores"); // submódulo en el sidebar contextual
  });
});

describe("panel — módulo Dominios (vistas)", () => {
  it("domainsIndexView: portafolio + registro; mensaje opcional", () => {
    const h = domainsIndexView({
      brandName: "Paneli",
      role: "customer",
      tenantId: "t1",
      accounts: [{ id: "d1", label: "midominio.com", status: "active" }],
    });
    expect(h).toContain("Dominios");
    expect(h).toContain('href="/panel/domains/d1"');
    expect(h).toContain('action="/panel/domains/register"');
    const msg = domainsIndexView({
      brandName: "Paneli",
      role: "customer",
      tenantId: "t1",
      accounts: [],
      message: "El dominio x no está disponible.",
    });
    expect(msg).toContain("no está disponible");
  });

  it("domainContextView en ?m=contacts muestra contactos y formulario", () => {
    const h = domainContextView({
      brandName: "Paneli",
      account: { id: "d1", label: "midominio.com", status: "active", externalRef: "midominio.com" },
      active: "contacts",
      contacts: [{ name: "Juan", email: "j@x.com", phone: "" }],
    });
    expect(h).toContain("Perfiles de contacto (1)");
    expect(h).toContain("Juan");
    expect(h).toContain('action="/panel/domains/d1/contacts"');
  });

  it("domainContextView en ?m=dns reutiliza el editor de zona", () => {
    const h = domainContextView({
      brandName: "Paneli",
      account: { id: "d1", label: "midominio.com", status: "active", externalRef: "midominio.com" },
      active: "dns",
      dnsRecords: [{ id: "x", type: "A", name: "@", value: "1.2.3.4", ttl: 3600, priority: 0 }],
    });
    expect(h).toContain("Registros DNS (1)");
    expect(h).toContain('action="/panel/domains/d1/dns"');
  });
});

describe("panel — capacidad y precios (vista)", () => {
  it("capacityView muestra el catálogo, los supuestos y el aviso de referencia", () => {
    const rows = buildCapacityTable(DEFAULT_ASSUMPTIONS);
    const h = capacityView({
      brandName: "Paneli",
      rows,
      assumptions: DEFAULT_ASSUMPTIONS,
      profiles: DEFAULT_PROFILES,
      asOf: CATALOG_AS_OF,
    });
    expect(h).toContain("Hetzner");
    expect(h).toContain("Contabo");
    expect(h).toContain("WordPress"); // cabecera de perfil
    expect(h).toContain("Costo/cliente");
    expect(h).toContain("referencia"); // disclaimer
    expect(h).toContain('action="/panel/capacity"'); // form de supuestos
    expect(h).toContain('value="8"'); // clientsPerVcpu por defecto
  });
});

describe("panel — módulo Object Storage (vistas)", () => {
  it("storageIndexView lista espacios; estado vacío con botón de ejemplo", () => {
    const full = storageIndexView({
      brandName: "Paneli",
      role: "customer",
      tenantId: "t1",
      accounts: [{ id: "s1", label: "storage-x", status: "active" }],
    });
    expect(full).toContain("Storage");
    expect(full).toContain('href="/panel/storage/s1"');
    const empty = storageIndexView({ brandName: "Paneli", role: "customer", tenantId: "t1", accounts: [] });
    expect(empty).toContain('action="/panel/storage/sample"');
  });

  it("storageContextView (buckets) lista buckets, badge de acceso y form de crear", () => {
    const h = storageContextView({
      brandName: "Paneli",
      account: { id: "s1", label: "storage-x", status: "active", externalRef: "storage-x" },
      active: "buckets",
      info: defaultStorageInfo("storage-x"),
      buckets: [{ name: "mis-archivos", access: "public", region: "auto", sizeBytes: 2048, objects: 3, createdAt: "2026-01-01T00:00:00Z" }],
    });
    expect(h).toContain("Buckets (1)");
    expect(h).toContain("mis-archivos");
    expect(h).toContain("público");
    expect(h).toContain('action="/panel/storage/s1/buckets"');
  });

  it("storageContextView (connect) muestra el endpoint S3 y ejemplo aws-cli", () => {
    const h = storageContextView({
      brandName: "Paneli",
      account: { id: "s1", label: "storage-x", status: "active", externalRef: "storage-x" },
      active: "connect",
      info: defaultStorageInfo("storage-x"),
    });
    expect(h).toContain("s3.paneli.app");
    expect(h).toContain("aws --endpoint-url");
  });

  it("storageContextView (keys) lista el id sin secreto; con newKey muestra el secreto una vez", () => {
    const acc = { id: "s1", label: "storage-x", status: "active", externalRef: "storage-x" };
    const list = storageContextView({
      brandName: "Paneli", account: acc, active: "keys", info: defaultStorageInfo("storage-x"),
      keys: [{ accessKeyId: "AKIA1", createdAt: "2026-01-01T00:00:00Z" }],
    });
    expect(list).toContain("AKIA1");
    expect(list).not.toContain("supersecret");
    const created = storageContextView({
      brandName: "Paneli", account: acc, active: "keys", info: defaultStorageInfo("storage-x"),
      keys: [{ accessKeyId: "AKIA1", createdAt: "2026-01-01T00:00:00Z" }],
      newKey: { accessKeyId: "AKIA1", secretAccessKey: "supersecret-1", createdAt: "2026-01-01T00:00:00Z" },
    });
    expect(created).toContain("supersecret-1");
    expect(created.toLowerCase()).toContain("una"); // aviso "se muestra una sola vez"
  });

  it("storageContextView (buckets) al tope de cuota bloquea el alta y muestra el límite", () => {
    const acc = { id: "s1", label: "storage-x", status: "active", externalRef: "storage-x" };
    const h = storageContextView({
      brandName: "Paneli", account: acc, active: "buckets", info: defaultStorageInfo("storage-x"),
      buckets: [
        { name: "a", access: "private", region: "auto", sizeBytes: 0, objects: 0, createdAt: "2026-01-01T00:00:00Z" },
        { name: "b", access: "private", region: "auto", sizeBytes: 0, objects: 0, createdAt: "2026-01-01T00:00:00Z" },
      ],
      bucketQuota: { used: 2, limit: 2 },
    });
    expect(h).toContain("Buckets (2/2)"); // contador con cuota
    expect(h).toContain("Mejora el plan"); // bloqueado
    expect(h).not.toContain('id="bk-name"'); // sin formulario de crear
  });
});

describe("panel — módulo VPS (vistas)", () => {
  it("vpsIndexView lista instancias; estado vacío con botón de ejemplo", () => {
    const full = vpsIndexView({
      brandName: "Paneli",
      role: "customer",
      tenantId: "t1",
      accounts: [{ id: "v1", label: "vps-x", status: "active" }],
    });
    expect(full).toContain("VPS");
    expect(full).toContain('href="/panel/vps/v1"');
    const empty = vpsIndexView({ brandName: "Paneli", role: "customer", tenantId: "t1", accounts: [] });
    expect(empty).toContain('action="/panel/vps/sample"');
  });

  it("vpsContextView (overview) muestra specs, IP y botones de energía", () => {
    const h = vpsContextView({
      brandName: "Paneli",
      account: { id: "v1", label: "vps-x", status: "active", externalRef: "vps-x" },
      active: "overview",
      instance: VPS_INST,
    });
    expect(h).toContain("203.0.113.5");
    expect(h).toContain('action="/panel/vps/v1/power"');
    expect(h).toContain("encendida");
  });

  it("vpsContextView (os) muestra el reinstalador con plantillas", () => {
    const h = vpsContextView({
      brandName: "Paneli",
      account: { id: "v1", label: "vps-x", status: "active", externalRef: "vps-x" },
      active: "os",
      instance: VPS_INST,
    });
    expect(h).toContain('action="/panel/vps/v1/reinstall"');
    expect(h).toContain("Ubuntu 22.04");
  });

  it("vpsContextView (backups) lista backups y el formulario de crear", () => {
    const h = vpsContextView({
      brandName: "Paneli",
      account: { id: "v1", label: "vps-x", status: "active", externalRef: "vps-x" },
      active: "backups",
      instance: VPS_INST,
      backups: [{ id: "b1", createdAt: "2026-01-01T00:00:00Z", note: "mi-backup" }],
    });
    expect(h).toContain("Backups (1)");
    expect(h).toContain("mi-backup");
    expect(h).toContain('action="/panel/vps/v1/backups"');
  });

  it("vpsContextView (firewall) lista reglas y el formulario de añadir", () => {
    const h = vpsContextView({
      brandName: "Paneli",
      account: { id: "v1", label: "vps-x", status: "active", externalRef: "vps-x" },
      active: "firewall",
      instance: VPS_INST,
      firewall: [{ id: "f1", port: "22", action: "allow", source: "any" }],
    });
    expect(h).toContain("Reglas de firewall (1)");
    expect(h).toContain('action="/panel/vps/v1/firewall"');
  });

  it("vpsContextView (access) muestra el comando SSH y la gestión de claves", () => {
    const h = vpsContextView({
      brandName: "Paneli",
      account: { id: "v1", label: "vps-x", status: "active", externalRef: "vps-x" },
      active: "access",
      instance: VPS_INST,
      sshKeys: [{ id: "k1", name: "laptop", publicKey: "ssh-ed25519 AAAA usuario@host" }],
    });
    expect(h).toContain("Conexión SSH");
    expect(h).toContain("203.0.113.5"); // ip de la instancia
    expect(h).toContain("Claves SSH (1)");
    expect(h).toContain("laptop");
    expect(h).toContain('action="/panel/vps/v1/ssh-keys"');
  });
});

describe("panel — i18n y accesibilidad", () => {
  it("layout en español incluye lang, footer y selector de idioma", () => {
    const h = loginView("Paneli", "es");
    expect(h).toContain('lang="es"');
    expect(h).toContain("langsw");
    expect(h).toContain('href="?lang=en"');
  });

  it("loginView en inglés traduce textos y footer", () => {
    const h = loginView("Paneli", "en");
    expect(h).toContain('lang="en"');
    expect(h).toContain("Sign in");
    expect(h).toContain("Create account");
    expect(h).toContain("Your hosting platform"); // footer traducido
  });

  it("topnav traducido aparece en una vista de índice en inglés", () => {
    const h = sitesIndexView({ brandName: "Paneli", role: "customer", tenantId: "t", accounts: [], locale: "en" });
    expect(h).toContain("Websites"); // nav.sites en inglés
    expect(h).toContain("Domains"); // nav.domains en inglés
  });

  it("sitesIndexView en inglés traduce título, vacío y botón", () => {
    const h = sitesIndexView({ brandName: "Paneli", role: "customer", tenantId: "t", accounts: [], locale: "en" });
    expect(h).toContain("No hosting accounts in your scope yet.");
    expect(h).toContain("Create sample account");
  });

  it("dashboardView en inglés traduce el resumen", () => {
    const h = dashboardView({
      brandName: "Paneli",
      role: "customer",
      tenantId: "x",
      counts: { sites: 0, emails: 0, domains: 0, vps: 0, storage: 0 },
      scopeTenants: ["x"],
      subscriptions: [],
      locale: "en",
    });
    expect(h).toContain("My panel");
    expect(h).toContain("Quick actions");
  });
});

describe("panel — Infraestructura (vista)", () => {
  it("infraView muestra nodos, registro y atachado", () => {
    const h = infraView({
      brandName: "Paneli",
      nodes: [{ id: "n1", name: "nodo-1", region: "sa", agentUrl: "https://n1", status: "online", capabilities: ["web"] }],
      attachables: [{ id: "r1", label: "acct", kind: "web" }],
    });
    expect(h).toContain("nodo-1");
    expect(h).toContain("online");
    expect(h).toContain('action="/panel/infra/nodes"'); // registrar
    expect(h).toContain('action="/panel/infra/attach"'); // atachar
  });

  it("dashboard owner enlaza a Infraestructura, Planes y Facturas", () => {
    const h = dashboardView({
      brandName: "Paneli",
      role: "owner_admin",
      tenantId: "t1",
      counts: { sites: 0, emails: 0, domains: 0, vps: 0, storage: 0 },
      scopeTenants: ["t1"],
      subscriptions: [],
    });
    expect(h).toContain('href="/panel/infra"');
    expect(h).toContain('href="/panel/plans"');
    expect(h).toContain('href="/panel/invoices"');
  });
});

describe("panel — Comercial (vistas)", () => {
  it("plansView muestra planes, contratar y el formulario de creación", () => {
    const h = plansView({
      brandName: "Paneli",
      plans: [
        { id: "p1", name: "Negocio", price: 49, currency: "PEN", billingCycle: "monthly", entitlements: [{ serviceType: "web", limits: { sites: 3 } }] },
      ],
    });
    expect(h).toContain("Negocio");
    expect(h).toContain('action="/panel/plans/p1/subscribe"'); // contratar
    expect(h).toContain('action="/panel/plans"'); // crear
    expect(h).toContain("cap_web");
  });

  it("invoicesView (admin) muestra facturas y 'marcar pagada' en las abiertas", () => {
    const h = invoicesView({
      brandName: "Paneli",
      role: "owner_admin",
      invoices: [{ id: "inv12345", amount: 49, currency: "PEN", status: "open", subscriptionId: "s1" }],
    });
    expect(h).toContain("49 PEN");
    expect(h).toContain("abierta");
    expect(h).toContain('action="/panel/invoices/inv12345/pay"');
  });

  it("invoicesView (cliente) ofrece pagar por transferencia (subir comprobante)", () => {
    const h = invoicesView({
      brandName: "Paneli",
      role: "customer",
      invoices: [{ id: "inv12345", amount: 49, currency: "PEN", status: "open", subscriptionId: "s1" }],
    });
    expect(h).toContain("Pagar por transferencia");
    expect(h).toContain('action="/panel/invoices/inv12345/proof"');
    expect(h).toContain('enctype="multipart/form-data"');
    expect(h).not.toContain("/pay"); // el cliente no marca pagada
  });

  it("invoicesView marca 'en revisión' si la factura ya tiene un comprobante pendiente", () => {
    const h = invoicesView({
      brandName: "Paneli",
      role: "customer",
      invoices: [{ id: "inv12345", amount: 49, currency: "PEN", status: "open", subscriptionId: "s1" }],
      pendingInvoiceIds: ["inv12345"],
    });
    expect(h).toContain("en revisión");
    expect(h).not.toContain('action="/panel/invoices/inv12345/proof"');
  });

  it("invoicesView (admin) muestra la cola de comprobantes por revisar con aprobar/rechazar", () => {
    const h = invoicesView({
      brandName: "Paneli",
      role: "owner_admin",
      invoices: [{ id: "inv12345", amount: 49, currency: "PEN", status: "open", subscriptionId: "s1" }],
      pendingInvoiceIds: ["inv12345"],
      pendingProofs: [{ id: "pr1", invoiceId: "inv12345", amount: 49, currency: "PEN", mime: "image/png", note: "op 123", createdAt: "2026-01-01T00:00:00Z" }],
    });
    expect(h).toContain("Comprobantes por revisar (1)");
    expect(h).toContain('href="/panel/proofs/pr1/file"');
    expect(h).toContain('action="/panel/proofs/pr1/approve"');
    expect(h).toContain('action="/panel/proofs/pr1/reject"');
  });

  it("invoicesView (admin) tiene el formulario de datos bancarios con su valor", () => {
    const h = invoicesView({
      brandName: "Paneli",
      role: "owner_admin",
      invoices: [],
      paymentInstructions: "BCP 123-456 · Titular: Mi SAC",
    });
    expect(h).toContain("Datos para transferencias");
    expect(h).toContain('action="/panel/invoices/instructions"');
    expect(h).toContain("BCP 123-456 · Titular: Mi SAC");
  });

  it("invoicesView (cliente) muestra los datos bancarios y, si fue rechazado, ofrece reintentar", () => {
    const h = invoicesView({
      brandName: "Paneli",
      role: "customer",
      invoices: [{ id: "inv12345", amount: 49, currency: "PEN", status: "open", subscriptionId: "s1" }],
      rejectedInvoiceIds: ["inv12345"],
      paymentInstructions: "BCP 123-456",
    });
    expect(h).toContain("Datos para la transferencia");
    expect(h).toContain("BCP 123-456");
    expect(h).toContain("Reintentar transferencia");
    expect(h).toContain("rechazado");
  });

  it("teamView muestra miembros, invitaciones pendientes y formularios", () => {
    const h = teamView({
      brandName: "Paneli",
      members: [{ email: "yo@x.com", role: "owner_admin", tenantId: "owner123" }],
      invites: [{ email: "pend@x.com", role: "customer", tenantId: "owner", used: false }],
    });
    expect(h).toContain("yo@x.com");
    expect(h).toContain("pend@x.com");
    expect(h).toContain('action="/panel/team/invite-customer"');
    expect(h).toContain('action="/panel/team/invite-reseller"');
  });

  it("brandView muestra el formulario con los valores actuales", () => {
    const h = brandView({
      brandName: "Paneli",
      current: { displayName: "Hosting Ana", locale: "en", supportEmail: "s@x.com" },
    });
    expect(h).toContain('value="Hosting Ana"');
    expect(h).toContain('value="s@x.com"');
    expect(h).toContain('action="/panel/brand"');
  });

  it("brandView (v2) tiene campos de dominio, logo y color con sus valores", () => {
    const h = brandView({
      brandName: "Paneli",
      current: {
        displayName: "Hosting Ana", locale: "es", supportEmail: null,
        panelDomain: "panel.ana.com", logoUrl: "https://ana.com/l.png", primaryColor: "#00aa88",
      },
    });
    expect(h).toContain('name="panelDomain"');
    expect(h).toContain('value="panel.ana.com"');
    expect(h).toContain('name="logoUrl"');
    expect(h).toContain('name="primaryColor"');
    expect(h).toContain('value="#00aa88"');
  });
});

describe("panel — submódulos informativos (ya no quedan 'pronto')", () => {
  const webAcc = { id: "r1", label: "acct", status: "active", externalRef: "acct" };
  const mailAcc = { id: "e1", label: "mail-x", status: "active", externalRef: "mail-x" };
  const domAcc = { id: "d1", label: "midominio.com", status: "active", externalRef: "midominio.com" };

  it("Sitios → Avanzado (SSH/PHP), sin 'próximo slice'", () => {
    const h = siteContextView({ brandName: "Paneli", account: webAcc, active: "advanced", sites: [] });
    expect(h).toContain("Avanzado");
    expect(h).toContain("ssh ");
    expect(h).not.toContain("próximo slice");
  });

  it("Emails → Catch-all y Registros (MX/DKIM)", () => {
    expect(emailContextView({ brandName: "Paneli", account: mailAcc, active: "catchall", mailboxes: [] })).toContain("Catch-all");
    const rec = emailContextView({ brandName: "Paneli", account: mailAcc, active: "records", mailboxes: [] });
    expect(rec).toContain("Registros de email");
    expect(rec).toContain("DKIM");
  });

  it("Dominios → Transferencia (EPP)", () => {
    const h = domainContextView({ brandName: "Paneli", account: domAcc, active: "transfer" });
    expect(h).toContain("Transferencia");
    expect(h).toContain("EPP");
  });
});
