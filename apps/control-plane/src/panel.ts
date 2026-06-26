/**
 * Vistas del panel (server-rendered, puras → testeables). Role-aware: owner ve
 * todo, reseller su subárbol, cliente lo suyo. Auth demo por cookie (better-auth
 * real pendiente). HTML con estilos inline para un solo deploy en el Worker.
 */

import {
  WEB_SUBMODULES, APP_CATALOG, EMAIL_SUBMODULES, DOMAIN_SUBMODULES, VPS_SUBMODULES, VPS_TEMPLATES,
  STORAGE_SUBMODULES, formatBytes,
  type Website, type Database, type FtpAccount, type DnsRecord, type SslCertificate, type InstalledApp,
  type Mailbox, type Forwarder, type EmailAlias, type ContactProfile,
  type VpsInstance, type VpsBackup, type FirewallRule, type SshKey,
  type Bucket, type StorageInfo, type AccessKey, type NewAccessKey,
  type CapacityRow, type CapacityAssumptions, type WorkloadProfile,
} from "@paneli/core";
import { t, type Locale } from "./i18n";

export interface PanelActor {
  role: string;
  tenantId: string;
}

/** Escapa texto derivado de usuario (dominios, labels) para inyectarlo en HTML. */
export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;");
}

export interface DashboardData {
  brandName: string;
  role: string;
  tenantId: string;
  counts: { sites: number; emails: number; domains: number; vps: number; storage: number };
  scopeTenants: string[];
  subscriptions: { id: string; tenantId: string }[];
  locale?: Locale;
}

export function roleLabel(role: string): string {
  return role === "owner_admin"
    ? "Owner (Administrador)"
    : role === "reseller_admin"
      ? "Reseller"
      : role === "customer"
        ? "Cliente"
        : role;
}

const STYLE = `:root{--brand:#2563eb}
*{box-sizing:border-box}body{font-family:system-ui,-apple-system,sans-serif;margin:0;background:#f7f8fa;color:#111827}
header{background:#0b1b34;color:#fff;padding:14px 24px;display:flex;align-items:center;justify-content:space-between}
header .brand{font-weight:700}header a{color:#fff}main{max-width:980px;margin:24px auto;padding:0 20px}
h1{font-size:20px;margin:.2em 0 .5em}.card{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:18px;margin-bottom:16px}
.card h2{font-size:14px;margin:0 0 10px;color:#0b1b34}table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:8px 6px;border-bottom:1px solid #e5e7eb}th{color:#6b7280;font-weight:600}
code{font-family:ui-monospace,monospace;font-size:12px;color:#374151}.muted{color:#6b7280;font-size:13px}
.pill{display:inline-block;background:#eff6ff;color:var(--brand);border:1px solid #bfdbfe;border-radius:999px;padding:1px 8px;font-size:12px}
input,select,button{font:inherit;padding:8px 10px;border:1px solid #e5e7eb;border-radius:8px}
button{background:var(--brand);color:#fff;border:none;cursor:pointer}label{display:block;font-size:13px;margin:10px 0 4px;color:#374151}
button.danger{background:#fff;color:#b91c1c;border:1px solid #fecaca;padding:4px 10px;font-size:12px}
.topnav{display:flex;gap:4px;margin:0 0 18px}.topnav a{color:#374151;text-decoration:none;padding:6px 12px;border-radius:8px;font-size:14px}
.topnav a.on{background:#0b1b34;color:#fff}.topnav a:hover{background:#eef2ff}
.topnav .navsep{display:inline-block;width:1px;height:18px;background:#d1d5db;margin:0 6px;vertical-align:middle}
.ctx{display:flex;gap:18px;align-items:flex-start}.side{flex:0 0 200px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:8px}
.side .sm{display:block;padding:8px 10px;border-radius:8px;color:#374151;text-decoration:none;font-size:14px}
.side a.sm:hover{background:#eef2ff}.side .sm.active{background:#eff6ff;color:var(--brand);font-weight:600}
.side .sm.muted{color:#9ca3af}.soon{font-size:10px;background:#f3f4f6;color:#6b7280;border-radius:6px;padding:0 5px;margin-left:4px}
.content{flex:1;min-width:0}.crumb{font-size:13px;color:#6b7280;margin:0 0 12px}.crumb a{color:var(--brand);text-decoration:none}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:0 0 16px}
.modcard{display:block;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:16px;text-decoration:none;color:#0b1b34}
.modcard:hover{border-color:#bfdbfe;box-shadow:0 1px 6px rgba(37,99,235,.08)}
.modcount{font-size:28px;font-weight:700;line-height:1}.modlabel{color:#6b7280;font-size:13px;margin-top:6px}
.qbtn{display:inline-block;margin:4px 8px 4px 0;padding:8px 14px;border:1px solid #e5e7eb;border-radius:8px;text-decoration:none;color:var(--brand);font-size:14px}
.qbtn:hover{background:#eff6ff}
footer{max-width:980px;margin:28px auto;padding:14px 20px;color:#9ca3af;font-size:12px;border-top:1px solid #e5e7eb;display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between}
.langsw a{color:#6b7280;text-decoration:none;padding:1px 5px;border-radius:5px}.langsw a.on{background:#0b1b34;color:#fff}
a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
@media(max-width:720px){.grid{grid-template-columns:repeat(2,1fr)}.ctx{flex-direction:column}.side{flex-basis:auto;width:100%}.topnav{overflow-x:auto}}`;

export function layout(title: string, brand: string, body: string, locale: Locale = "es"): string {
  const sw = `<span class="langsw">${t(locale, "lang.label")}: <a href="?lang=es"${locale === "es" ? ' class="on" aria-current="true"' : ""}>ES</a> <a href="?lang=en"${locale === "en" ? ' class="on" aria-current="true"' : ""}>EN</a></span>`;
  return (
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} — ${esc(brand)}</title><style>${STYLE}</style></head>` +
    `<body><header><span class="brand">${esc(brand)}</span><span class="muted" style="color:#cbd5e1">${esc(title)}</span></header>` +
    `<main>${body}</main>` +
    `<footer><span>${esc(brand)} · ${t(locale, "footer.tagline")}</span>${sw}</footer></body></html>`
  );
}

export function loginView(brand: string, locale: Locale = "es"): string {
  const body = `<h1>${t(locale, "login.title")}</h1>
<div class="card"><form id="authf" onsubmit="return false">
<label for="lf-email">${t(locale, "login.email")}</label><input id="lf-email" name="email" type="email" autocomplete="email" placeholder="tucorreo@ejemplo.com" style="width:320px">
<label for="lf-pass">${t(locale, "login.password")}</label><input id="lf-pass" name="password" type="password" autocomplete="current-password" placeholder="••••••••" style="width:320px">
<div style="margin-top:14px;display:flex;gap:8px">
<button type="button" data-mode="signin">${t(locale, "login.signin")}</button>
<button type="button" data-mode="signup" style="background:#0b1b34">${t(locale, "login.signup")}</button>
</div>
<p id="msg" class="muted" role="status" aria-live="polite"></p>
</form></div>
<p class="muted">${t(locale, "login.firstOwner")} ${t(locale, "login.demo")} <a href="/panel/seed">${t(locale, "login.seed")}</a>.</p>
<script>
const T={err:${JSON.stringify(t(locale, "login.error"))},net:${JSON.stringify(t(locale, "login.netError"))}};
const f=document.getElementById('authf');
f.addEventListener('click',async e=>{
  if(e.target.tagName!=='BUTTON')return;
  const mode=e.target.dataset.mode,email=f.email.value,password=f.password.value;
  const msg=document.getElementById('msg');msg.textContent='…';
  const path=mode==='signup'?'/api/auth/sign-up/email':'/api/auth/sign-in/email';
  const payload=mode==='signup'?{email,password,name:email.split('@')[0]}:{email,password};
  try{
    const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    if(r.ok){location.href='/panel';return}
    msg.textContent=T.err+': '+(await r.text()).slice(0,180);
  }catch(_){msg.textContent=T.net;}
});
</script>`;
  return layout(t(locale, "login.title"), brand, body, locale);
}

export function dashboardView(d: DashboardData): string {
  const lc = d.locale ?? "es";
  const headingKey =
    d.role === "owner_admin" ? "home.heading.owner"
    : d.role === "reseller_admin" ? "home.heading.reseller"
    : "home.heading.customer";
  const noteKey =
    d.role === "owner_admin" ? "home.note.owner"
    : d.role === "reseller_admin" ? "home.note.reseller"
    : "home.note.customer";

  const modCard = (label: string, count: number, href: string) =>
    `<a class="modcard" href="${href}"><div class="modcount">${count}</div><div class="modlabel">${label}</div></a>`;
  const summary = `<div class="grid">
${modCard(t(lc, "nav.sites"), d.counts.sites, "/panel/sites")}
${modCard(t(lc, "nav.emails"), d.counts.emails, "/panel/emails")}
${modCard(t(lc, "nav.domains"), d.counts.domains, "/panel/domains")}
${modCard(t(lc, "nav.vps"), d.counts.vps, "/panel/vps")}
${modCard(t(lc, "nav.storage"), d.counts.storage, "/panel/storage")}
</div>`;

  const quick = `<div class="card"><h2>${t(lc, "home.quick")}</h2>
<a class="qbtn" href="/panel/sites">${t(lc, "home.q.sites")}</a>
<a class="qbtn" href="/panel/emails">${t(lc, "home.q.emails")}</a>
<a class="qbtn" href="/panel/domains">${t(lc, "nav.domains")}</a>
<a class="qbtn" href="/panel/vps">${t(lc, "nav.vps")}</a></div>`;

  // Vista de administración (owner/reseller): alcance de tenants + suscripciones.
  const isAdmin = d.role === "owner_admin" || d.role === "reseller_admin";
  const tenantRows = d.scopeTenants
    .map((x) => `<tr><td><code>${x}</code>${x === d.tenantId ? ' <span class="pill">tú</span>' : ""}</td></tr>`)
    .join("");
  const subRows = d.subscriptions.length
    ? d.subscriptions
        .map((s) => `<tr><td><code>${s.id.slice(0, 8)}…</code></td><td><code>${s.tenantId.slice(0, 8)}…</code></td></tr>`)
        .join("")
    : `<tr><td colspan="2" class="muted">—</td></tr>`;
  const adminCards = isAdmin
    ? `<div class="card"><h2>${t(lc, "home.scope")} (${d.scopeTenants.length})</h2>
<table><thead><tr><th>Tenant</th></tr></thead><tbody>${tenantRows}</tbody></table></div>
<div class="card"><h2>${t(lc, "home.subs")} (${d.subscriptions.length})</h2>
<table><thead><tr><th>${t(lc, "home.subs")}</th><th>Tenant</th></tr></thead><tbody>${subRows}</tbody></table>
<p style="margin-top:10px"><a class="qbtn" href="/panel/team">Equipo →</a> <a class="qbtn" href="/panel/plans">Planes →</a> <a class="qbtn" href="/panel/invoices">Facturas →</a> <a class="qbtn" href="/panel/brand">Marca →</a> <a class="qbtn" href="/panel/infra">Infraestructura →</a></p></div>`
    : "";

  const body = `${topnav("home", lc, isAdmin)}
<div style="display:flex;justify-content:space-between;align-items:center">
<h1>${t(lc, headingKey)}</h1>
<span class="muted"><span class="pill">${roleLabel(d.role)}</span> · <code>${d.tenantId.slice(0, 8)}…</code> · <a href="#" onclick="fetch('/api/auth/sign-out',{method:'POST'}).then(()=>location.href='/panel/login');return false" style="color:var(--brand)">${t(lc, "action.logout")}</a></span>
</div>
<p class="muted">${t(lc, noteKey)}</p>
${summary}
${quick}
${adminCards}`;
  return layout(t(lc, "nav.home"), d.brandName, body, lc);
}

// ── Módulo "Sitios web" (loop de hosting compartido; docs/08) ──────────────────

export function isAdminRole(role: string): boolean {
  return role === "owner_admin" || role === "reseller_admin";
}

/** Nav principal. `active` = clave del módulo actual. `admin` añade los accesos de
 *  administración (Equipo/Planes/Facturas/Marca/Infra) para owner/reseller. */
function topnav(active: string, locale: Locale = "es", admin = false): string {
  const en = locale === "en";
  const link = (k: string, label: string, h: string) =>
    `<a href="${h}"${k === active ? ' class="on" aria-current="page"' : ""}>${label}</a>`;
  const items: [string, Parameters<typeof t>[1], string][] = [
    ["home", "nav.home", "/panel"],
    ["sites", "nav.sites", "/panel/sites"],
    ["emails", "nav.emails", "/panel/emails"],
    ["domains", "nav.domains", "/panel/domains"],
    ["vps", "nav.vps", "/panel/vps"],
    ["storage", "nav.storage", "/panel/storage"],
    ["invoices", "nav.invoices", "/panel/invoices"],
  ];
  let html = items.map(([k, nk, h]) => link(k, t(locale, nk), h)).join("");
  if (admin) {
    const adminItems: [string, string, string][] = [
      ["team", en ? "Team" : "Equipo", "/panel/team"],
      ["plans", en ? "Plans" : "Planes", "/panel/plans"],
      ["brand", en ? "Brand" : "Marca", "/panel/brand"],
      ["infra", "Infra", "/panel/infra"],
    ];
    html += `<span class="navsep"></span>` + adminItems.map(([k, l, h]) => link(k, l, h)).join("");
  }
  return `<nav class="topnav" aria-label="${en ? "Main" : "Principal"}">${html}</nav>`;
}

export interface WebAccountView {
  id: string;
  label: string;
  status: string;
  externalRef?: string;
}

/** Nivel 2: índice del módulo — cuentas de hosting del alcance. */
export function sitesIndexView(d: {
  brandName: string;
  role: string;
  tenantId: string;
  accounts: WebAccountView[];
  locale?: Locale;
}): string {
  const lc = d.locale ?? "es";
  const rows = d.accounts.length
    ? d.accounts
        .map(
          (a) =>
            `<tr><td><a href="/panel/sites/${a.id}">${esc(a.label)}</a></td><td><span class="pill">${esc(a.status)}</span></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="2" class="muted">${t(lc, "sites.empty")}</td></tr>`;
  const starter =
    d.accounts.length === 0
      ? `<div class="card"><h2>${t(lc, "start.title")}</h2>
<p class="muted">${t(lc, "sites.start")}</p>
<form method="post" action="/panel/sites/sample"><button>${t(lc, "sites.startBtn")}</button></form></div>`
      : "";
  const body = `${topnav("sites", lc, isAdminRole(d.role))}
<h1>${t(lc, "nav.sites")}</h1>
<p class="muted">${t(lc, "sites.desc")}</p>
<div class="card"><h2>${t(lc, "sites.all")} (${d.accounts.length})</h2>
<table><thead><tr><th>${t(lc, "sites.col")}</th><th>${t(lc, "col.status")}</th></tr></thead><tbody>${rows}</tbody></table></div>
${starter}`;
  return layout(t(lc, "nav.sites"), d.brandName, body, lc);
}

/** Nivel 3: recurso elegido — sidebar contextual + contenido del submódulo activo. */
export function siteContextView(d: {
  brandName: string;
  account: WebAccountView;
  active: string;
  sites: Website[];
  databases?: Database[];
  phpMyAdminUrl?: string;
  ftpAccounts?: FtpAccount[];
  fileManagerUrl?: string;
  dnsRecords?: DnsRecord[];
  sslCertificates?: SslCertificate[];
  apps?: InstalledApp[];
  siteQuota?: { used: number; limit: number | null };
  dbQuota?: { used: number; limit: number | null };
}): string {
  const side = WEB_SUBMODULES.map((s) => {
    if (s.key === d.active) return `<span class="sm active">${s.label}</span>`;
    if (!s.ready) return `<span class="sm muted">${s.label}<span class="soon">pronto</span></span>`;
    return `<a class="sm" href="/panel/sites/${d.account.id}?m=${s.key}">${s.label}${s.external ? " ↗" : ""}</a>`;
  }).join("");

  const content =
    d.active === "sites"
      ? sitesPanel(d.account, d.sites, d.siteQuota)
      : d.active === "apps"
      ? appsPanel(d.account, d.apps ?? [])
      : d.active === "databases"
        ? databasesPanel(d.account, d.databases ?? [], d.phpMyAdminUrl ?? "", d.dbQuota)
        : d.active === "files"
          ? filesPanel(d.account, d.ftpAccounts ?? [], d.fileManagerUrl ?? "")
          : d.active === "dns"
            ? dnsPanel(`/panel/sites/${d.account.id}`, d.dnsRecords ?? [])
            : d.active === "ssl"
              ? sslPanel(d.account, d.sslCertificates ?? [])
              : d.active === "panel"
                ? accountSummary(d.account, d.sites.length)
                : d.active === "advanced"
                  ? advancedPanel(d.account)
                  : `<div class="card"><p class="muted">Este módulo llega en un próximo slice (ver <code>docs/08</code>).</p></div>`;

  const body = `${topnav("sites")}
<p class="crumb"><a href="/panel/sites">Sitios web</a> › <b>${esc(d.account.label)}</b></p>
<div class="ctx"><nav class="side">${side}</nav><section class="content">${content}</section></div>`;
  return layout(esc(d.account.label), d.brandName, body);
}

/** Contador con la cuota del plan + si está al tope (para bloquear el form de crear). */
function quotaCounter(
  count: number,
  quota?: { used: number; limit: number | null },
): { text: string; atLimit: boolean; limit: number | null } {
  const hasLimit = !!(quota && quota.limit !== null);
  return {
    text: hasLimit ? `${quota!.used}/${quota!.limit}` : String(count),
    atLimit: !!(quota && quota.limit !== null && quota.used >= quota.limit),
    limit: quota?.limit ?? null,
  };
}

function sitesPanel(
  account: WebAccountView,
  sites: Website[],
  quota?: { used: number; limit: number | null },
): string {
  const rows = sites.length
    ? sites
        .map(
          (s) =>
            `<tr><td>${esc(s.domain)}</td><td class="muted">${esc(s.kind ?? "")}</td><td>${s.ssl ? "🔒" : "—"}</td>` +
            `<td style="text-align:right"><form method="post" action="/panel/sites/${account.id}/sites/${encodeURIComponent(s.id)}/delete" onsubmit="return confirm('¿Borrar ${esc(s.domain)}?')"><button class="danger">Borrar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="muted">Sin sitios. Crea el primero abajo.</td></tr>`;
  const hasLimit = !!(quota && quota.limit !== null);
  const counter = hasLimit ? `${quota!.used}/${quota!.limit}` : String(sites.length);
  const atLimit = !!(quota && quota.limit !== null && quota.used >= quota.limit);
  const createCard = atLimit
    ? `<div class="card"><h2>Crear sitio</h2><p class="muted">Has alcanzado el límite de tu plan (${quota!.limit} sitios). Mejora el plan para crear más.</p></div>`
    : `<div class="card"><h2>Crear sitio</h2>
<form method="post" action="/panel/sites/${account.id}/sites">
<label for="site-dom">Dominio</label><input id="site-dom" name="domain" type="text" placeholder="ejemplo.com" style="width:320px" required>
<div style="margin-top:12px"><button>Crear sitio</button></div></form></div>`;
  return `<div class="card"><h2>Sitios (${counter})</h2>
<table><thead><tr><th>Dominio</th><th>Tipo</th><th>SSL</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
${createCard}`;
}

function databasesPanel(
  account: WebAccountView,
  dbs: Database[],
  phpMyAdminUrl: string,
  quota?: { used: number; limit: number | null },
): string {
  const rows = dbs.length
    ? dbs
        .map(
          (d) =>
            `<tr><td><code>${esc(d.name)}</code></td><td class="muted">${esc(d.user ?? "")}</td><td>${d.sizeMb ?? 0} MB</td>` +
            `<td style="text-align:right"><form method="post" action="/panel/sites/${account.id}/databases/${encodeURIComponent(d.name)}/delete" onsubmit="return confirm('¿Borrar ${esc(d.name)}?')"><button class="danger">Borrar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="muted">Sin bases de datos. Crea la primera abajo.</td></tr>`;
  const pma = phpMyAdminUrl
    ? `<p style="margin-top:10px"><a href="${phpMyAdminUrl}" target="_blank" rel="noopener">Abrir phpMyAdmin ↗</a></p>`
    : "";
  const q = quotaCounter(dbs.length, quota);
  const createCard = q.atLimit
    ? `<div class="card"><h2>Crear base de datos MySQL</h2><p class="muted">Has alcanzado el límite de tu plan (${q.limit} bases). Mejora el plan para crear más.</p></div>`
    : `<div class="card"><h2>Crear base de datos MySQL</h2>
<form method="post" action="/panel/sites/${account.id}/databases">
<label>Nombre de la base</label><input name="name" type="text" placeholder="mi_app" style="width:320px" required>
<label>Usuario</label><input name="user" type="text" placeholder="mi_app_user" style="width:320px" required>
<label>Contraseña</label><input name="password" type="password" placeholder="••••••••" style="width:320px" required>
<div style="margin-top:12px"><button>Crear base</button></div></form></div>`;
  return `<div class="card"><h2>Bases de datos (${q.text})</h2>
<table><thead><tr><th>Base</th><th>Usuario</th><th>Tamaño</th><th></th></tr></thead><tbody>${rows}</tbody></table>${pma}</div>
${createCard}`;
}

function filesPanel(account: WebAccountView, ftp: FtpAccount[], fileManagerUrl: string): string {
  const fm = fileManagerUrl
    ? `<p><a href="${fileManagerUrl}" target="_blank" rel="noopener">Abrir Administrador de archivos ↗</a></p>`
    : `<p class="muted">El gestor de archivos estará disponible cuando la cuenta tenga un Nodo asignado.</p>`;
  const rows = ftp.length
    ? ftp
        .map(
          (a) =>
            `<tr><td><code>${esc(a.username)}</code></td><td class="muted">${esc(a.homedir ?? "/")}</td>` +
            `<td style="text-align:right"><form method="post" action="/panel/sites/${account.id}/ftp/${encodeURIComponent(a.username)}/delete" onsubmit="return confirm('¿Borrar ${esc(a.username)}?')"><button class="danger">Borrar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="3" class="muted">Sin cuentas FTP. Crea la primera abajo.</td></tr>`;
  return `<div class="card"><h2>Administrador de archivos</h2>${fm}</div>
<div class="card"><h2>Cuentas FTP (${ftp.length})</h2>
<table><thead><tr><th>Usuario</th><th>Carpeta</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Crear cuenta FTP</h2>
<form method="post" action="/panel/sites/${account.id}/ftp">
<label>Usuario</label><input name="username" type="text" placeholder="ftp_user" style="width:320px" required>
<label>Contraseña</label><input name="password" type="password" placeholder="••••••••" style="width:320px" required>
<label>Carpeta (opcional)</label><input name="homedir" type="text" placeholder="/public_html" style="width:320px">
<div style="margin-top:12px"><button>Crear FTP</button></div></form></div>`;
}

function dnsPanel(basePath: string, records: DnsRecord[]): string {
  const rows = records.length
    ? records
        .map(
          (r) =>
            `<tr><td><span class="pill">${esc(r.type)}</span></td><td><code>${esc(r.name)}</code></td><td><code>${esc(r.value)}</code></td><td>${r.ttl}</td><td>${r.priority || "—"}</td>` +
            `<td style="text-align:right"><form method="post" action="${basePath}/dns/${encodeURIComponent(r.id)}/delete" onsubmit="return confirm('¿Borrar registro?')"><button class="danger">Borrar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="6" class="muted">Sin registros. Crea el primero abajo.</td></tr>`;
  const opts = ["A", "AAAA", "CNAME", "MX", "TXT"].map((t) => `<option>${t}</option>`).join("");
  return `<div class="card"><h2>Registros DNS (${records.length})</h2>
<table><thead><tr><th>Tipo</th><th>Nombre</th><th>Valor</th><th>TTL</th><th>Prio</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Crear registro</h2>
<form method="post" action="${basePath}/dns">
<label>Tipo</label><select name="type">${opts}</select>
<label>Nombre</label><input name="name" type="text" placeholder="@ o subdominio" style="width:320px" required>
<label>Valor</label><input name="value" type="text" placeholder="1.2.3.4 / destino" style="width:320px" required>
<label>TTL</label><input name="ttl" type="number" value="3600" style="width:160px">
<label>Prioridad (MX)</label><input name="priority" type="number" value="0" style="width:160px">
<div style="margin-top:12px"><button>Crear registro</button></div></form></div>`;
}

function sslPanel(account: WebAccountView, certs: SslCertificate[]): string {
  const rows = certs.length
    ? certs
        .map(
          (c) =>
            `<tr><td><code>${esc(c.domain)}</code></td><td>${c.active ? '<span class="pill">activo</span>' : "—"}</td><td class="muted">${esc(c.issuer)}</td><td class="muted">${esc(c.expiresAt || "—")}</td></tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="muted">Sin certificados. Emite el primero abajo.</td></tr>`;
  return `<div class="card"><h2>Certificados SSL (${certs.length})</h2>
<table><thead><tr><th>Dominio</th><th>Estado</th><th>Emisor</th><th>Expira</th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Emitir certificado (AutoSSL)</h2>
<form method="post" action="/panel/sites/${account.id}/ssl">
<label>Dominio</label><input name="domain" type="text" placeholder="ejemplo.com" style="width:320px" required>
<div style="margin-top:12px"><button>Emitir SSL</button></div></form></div>`;
}

function appCatalogName(key: string): string {
  return APP_CATALOG.find((a) => a.key === key)?.name ?? key;
}

function appsPanel(account: WebAccountView, apps: InstalledApp[]): string {
  const rows = apps.length
    ? apps
        .map(
          (a) =>
            `<tr><td>${esc(appCatalogName(a.app))}</td><td><code>${esc(a.domain)}</code></td><td class="muted">${esc(a.version)}</td>` +
            `<td style="text-align:right">${a.adminUrl ? `<a href="${a.adminUrl}" target="_blank" rel="noopener">Admin ↗</a> ` : ""}` +
            `<form method="post" action="/panel/sites/${account.id}/apps/${encodeURIComponent(a.id)}/uninstall" style="display:inline" onsubmit="return confirm('¿Desinstalar ${esc(appCatalogName(a.app))}?')"><button class="danger">Quitar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="muted">Sin aplicaciones instaladas. Instala una abajo.</td></tr>`;
  const opts = APP_CATALOG.map((a) => `<option value="${a.key}">${esc(a.name)}</option>`).join("");
  return `<div class="card"><h2>Aplicaciones instaladas (${apps.length})</h2>
<table><thead><tr><th>App</th><th>Dominio</th><th>Versión</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Autoinstalador (1-click)</h2>
<form method="post" action="/panel/sites/${account.id}/apps">
<label>Aplicación</label><select name="app">${opts}</select>
<label>Dominio</label><input name="domain" type="text" placeholder="ejemplo.com" style="width:320px" required>
<div style="margin-top:12px"><button>Instalar</button></div></form></div>`;
}

function accountSummary(account: WebAccountView, nSites: number): string {
  return `<div class="card"><h2>Resumen de la cuenta</h2>
<table>
<tr><td class="muted">Cuenta</td><td><code>${esc(account.externalRef ?? account.id)}</code></td></tr>
<tr><td class="muted">Estado</td><td><span class="pill">${esc(account.status)}</span></td></tr>
<tr><td class="muted">Sitios</td><td>${nSites}</td></tr>
</table></div>`;
}

function advancedPanel(account: WebAccountView): string {
  return `<div class="card"><h2>Avanzado</h2>
<p class="muted">Herramientas técnicas de la cuenta. Las acciones se ejecutan en el Nodo al conectar el agente.</p>
<table>
<tr><td class="muted">Acceso SSH</td><td><code>ssh ${esc(account.externalRef ?? account.id)}@nodo</code></td></tr>
<tr><td class="muted">Versión PHP</td><td>8.3</td></tr>
<tr><td class="muted">Cron jobs</td><td class="muted">gestionables vía agente</td></tr>
<tr><td class="muted">Git deploy</td><td class="muted">conectable vía agente</td></tr>
<tr><td class="muted">Editor de zona DNS</td><td><a href="/panel/sites/${account.id}?m=dns">ir a DNS →</a></td></tr>
</table></div>`;
}

// ── Módulo "Emails" (panel de cliente) ─────────────────────────────────────────

/** Nivel 2: índice del módulo — servicios de correo del alcance. */
export function emailsIndexView(d: {
  brandName: string;
  role: string;
  tenantId: string;
  accounts: WebAccountView[];
  locale?: Locale;
}): string {
  const lc = d.locale ?? "es";
  const rows = d.accounts.length
    ? d.accounts
        .map(
          (a) =>
            `<tr><td><a href="/panel/emails/${a.id}">${esc(a.label)}</a></td><td><span class="pill">${esc(a.status)}</span></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="2" class="muted">${t(lc, "emails.empty")}</td></tr>`;
  const starter =
    d.accounts.length === 0
      ? `<div class="card"><h2>${t(lc, "start.title")}</h2>
<p class="muted">${t(lc, "emails.start")}</p>
<form method="post" action="/panel/emails/sample"><button>${t(lc, "emails.startBtn")}</button></form></div>`
      : "";
  const body = `${topnav("emails", lc, isAdminRole(d.role))}
<h1>${t(lc, "nav.emails")}</h1>
<p class="muted">${t(lc, "emails.desc")}</p>
<div class="card"><h2>${t(lc, "emails.all")} (${d.accounts.length})</h2>
<table><thead><tr><th>${t(lc, "emails.col")}</th><th>${t(lc, "col.status")}</th></tr></thead><tbody>${rows}</tbody></table></div>
${starter}`;
  return layout(t(lc, "nav.emails"), d.brandName, body, lc);
}

/** Nivel 3: recurso de correo — sidebar contextual + submódulo activo. */
export function emailContextView(d: {
  brandName: string;
  account: WebAccountView;
  active: string;
  mailboxes?: Mailbox[];
  forwarders?: Forwarder[];
  aliases?: EmailAlias[];
  mailboxQuota?: { used: number; limit: number | null };
}): string {
  const side = EMAIL_SUBMODULES.map((s) => {
    if (s.key === d.active) return `<span class="sm active">${s.label}</span>`;
    if (!s.ready) return `<span class="sm muted">${s.label}<span class="soon">pronto</span></span>`;
    return `<a class="sm" href="/panel/emails/${d.account.id}?m=${s.key}">${s.label}</a>`;
  }).join("");
  const content =
    d.active === "mailboxes"
      ? mailboxesPanel(d.account, d.mailboxes ?? [], d.mailboxQuota)
      : d.active === "forwarders"
        ? forwardersPanel(d.account, d.forwarders ?? [])
        : d.active === "aliases"
          ? aliasesPanel(d.account, d.aliases ?? [])
          : d.active === "catchall"
            ? catchallPanel(d.account)
            : d.active === "records"
              ? emailRecordsPanel(d.account)
              : `<div class="card"><p class="muted">Este submódulo llega en un próximo slice.</p></div>`;
  const body = `${topnav("emails")}
<p class="crumb"><a href="/panel/emails">Emails</a> › <b>${esc(d.account.label)}</b></p>
<div class="ctx"><nav class="side">${side}</nav><section class="content">${content}</section></div>`;
  return layout(esc(d.account.label), d.brandName, body);
}

function mailboxesPanel(
  account: WebAccountView,
  mailboxes: Mailbox[],
  quota?: { used: number; limit: number | null },
): string {
  const rows = mailboxes.length
    ? mailboxes
        .map(
          (m) =>
            `<tr><td><code>${esc(m.address)}</code></td><td>${m.quotaMb} MB</td>` +
            `<td style="text-align:right"><form method="post" action="/panel/emails/${account.id}/mailboxes/${encodeURIComponent(m.address)}/delete" onsubmit="return confirm('¿Borrar ${esc(m.address)}?')"><button class="danger">Borrar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="3" class="muted">Sin buzones. Crea el primero abajo.</td></tr>`;
  const q = quotaCounter(mailboxes.length, quota);
  const createCard = q.atLimit
    ? `<div class="card"><h2>Crear buzón</h2><p class="muted">Has alcanzado el límite de tu plan (${q.limit} buzones). Mejora el plan para crear más.</p></div>`
    : `<div class="card"><h2>Crear buzón</h2>
<form method="post" action="/panel/emails/${account.id}/mailboxes">
<label>Dirección</label><input name="address" type="email" placeholder="hola@midominio.com" style="width:320px" required>
<label>Contraseña</label><input name="password" type="password" placeholder="••••••••" style="width:320px" required>
<div style="margin-top:12px"><button>Crear buzón</button></div></form></div>`;
  return `<div class="card"><h2>Buzones (${q.text})</h2>
<table><thead><tr><th>Dirección</th><th>Cuota</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
${createCard}`;
}

function forwardersPanel(account: WebAccountView, forwarders: Forwarder[]): string {
  const rows = forwarders.length
    ? forwarders
        .map(
          (f) =>
            `<tr><td><code>${esc(f.from)}</code></td><td><code>${esc(f.to)}</code></td>` +
            `<td style="text-align:right"><form method="post" action="/panel/emails/${account.id}/forwarders/${encodeURIComponent(f.from)}/delete" onsubmit="return confirm('¿Borrar reenviador?')"><button class="danger">Borrar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="3" class="muted">Sin reenviadores. Crea el primero abajo.</td></tr>`;
  return `<div class="card"><h2>Reenviadores (${forwarders.length})</h2>
<table><thead><tr><th>De</th><th>A</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Crear reenviador</h2>
<form method="post" action="/panel/emails/${account.id}/forwarders">
<label>De</label><input name="from" type="email" placeholder="ventas@midominio.com" style="width:320px" required>
<label>A</label><input name="to" type="email" placeholder="destino@gmail.com" style="width:320px" required>
<div style="margin-top:12px"><button>Crear reenviador</button></div></form></div>`;
}

function aliasesPanel(account: WebAccountView, aliases: EmailAlias[]): string {
  const rows = aliases.length
    ? aliases
        .map(
          (a) =>
            `<tr><td><code>${esc(a.alias)}</code></td><td><code>${esc(a.target)}</code></td>` +
            `<td style="text-align:right"><form method="post" action="/panel/emails/${account.id}/aliases/${encodeURIComponent(a.alias)}/delete" onsubmit="return confirm('¿Borrar alias?')"><button class="danger">Borrar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="3" class="muted">Sin alias. Crea el primero abajo.</td></tr>`;
  return `<div class="card"><h2>Alias (${aliases.length})</h2>
<table><thead><tr><th>Alias</th><th>Buzón destino</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Crear alias</h2>
<form method="post" action="/panel/emails/${account.id}/aliases">
<label>Alias</label><input name="alias" type="email" placeholder="info@midominio.com" style="width:320px" required>
<label>Buzón destino</label><input name="target" type="email" placeholder="hola@midominio.com" style="width:320px" required>
<div style="margin-top:12px"><button>Crear alias</button></div></form></div>`;
}

function catchallPanel(account: WebAccountView): string {
  return `<div class="card"><h2>Buzón Catch-all</h2>
<p class="muted">Recibe los correos enviados a direcciones inexistentes del dominio. Se activa al conectar un Nodo de correo.</p>
<form>
<label for="ca-dest">Buzón destino</label><input id="ca-dest" type="email" placeholder="catchall@midominio.com" style="width:320px" disabled>
<div style="margin-top:10px"><button disabled>Activar (requiere Nodo)</button></div></form>
<p class="muted"><a href="/panel/emails/${account.id}?m=mailboxes">Gestionar buzones →</a></p></div>`;
}

function emailRecordsPanel(account: WebAccountView): string {
  const recs: [string, string, string][] = [
    ["MX", "@", "mx.tunodo.net (prioridad 10)"],
    ["TXT · SPF", "@", "v=spf1 include:tunodo.net ~all"],
    ["TXT · DKIM", "default._domainkey", "v=DKIM1; k=rsa; p=MIGf..."],
    ["TXT · DMARC", "_dmarc", "v=DMARC1; p=none; rua=mailto:dmarc@…"],
  ];
  const rows = recs
    .map((r) => `<tr><td><span class="pill">${esc(r[0])}</span></td><td><code>${esc(r[1])}</code></td><td><code>${esc(r[2])}</code></td></tr>`)
    .join("");
  return `<div class="card"><h2>Registros de email (${esc(account.label)})</h2>
<p class="muted">Configura estos registros en el DNS del dominio para entrega y antispam. Los valores definitivos los da el Nodo de correo.</p>
<table><thead><tr><th>Tipo</th><th>Nombre</th><th>Valor</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// ── Módulo "Dominios" (panel de cliente) ───────────────────────────────────────

/** Nivel 2: portafolio + registro (simulado). */
export function domainsIndexView(d: {
  brandName: string;
  role: string;
  tenantId: string;
  accounts: WebAccountView[];
  message?: string;
  locale?: Locale;
}): string {
  const lc = d.locale ?? "es";
  const rows = d.accounts.length
    ? d.accounts
        .map(
          (a) =>
            `<tr><td><a href="/panel/domains/${a.id}">${esc(a.label)}</a></td><td><span class="pill">${esc(a.status)}</span></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="2" class="muted">${t(lc, "domains.empty")}</td></tr>`;
  const msg = d.message ? `<p class="muted" style="color:#b91c1c">${esc(d.message)}</p>` : "";
  const body = `${topnav("domains", lc, isAdminRole(d.role))}
<h1>${t(lc, "nav.domains")}</h1>
<p class="muted">${t(lc, "domains.desc")}</p>
<div class="card"><h2>${t(lc, "domains.all")} (${d.accounts.length})</h2>
<table><thead><tr><th>${t(lc, "domains.col")}</th><th>${t(lc, "col.status")}</th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>${t(lc, "domains.register")} <span class="muted" style="font-weight:400">(simulado)</span></h2>
${msg}
<form method="post" action="/panel/domains/register">
<label for="dom-reg">${t(lc, "domains.col")}</label><input id="dom-reg" name="domain" type="text" placeholder="midominio.com" style="width:320px" required>
<div style="margin-top:12px"><button>${t(lc, "domains.registerBtn")}</button></div></form></div>`;
  return layout(t(lc, "nav.domains"), d.brandName, body, lc);
}

/** Nivel 3: dominio seleccionado — sidebar contextual + submódulo. */
export function domainContextView(d: {
  brandName: string;
  account: WebAccountView;
  active: string;
  dnsRecords?: DnsRecord[];
  contacts?: ContactProfile[];
}): string {
  const side = DOMAIN_SUBMODULES.map((s) => {
    if (s.key === d.active) return `<span class="sm active">${s.label}</span>`;
    if (!s.ready) return `<span class="sm muted">${s.label}<span class="soon">pronto</span></span>`;
    return `<a class="sm" href="/panel/domains/${d.account.id}?m=${s.key}">${s.label}</a>`;
  }).join("");
  const content =
    d.active === "dns"
      ? dnsPanel(`/panel/domains/${d.account.id}`, d.dnsRecords ?? [])
      : d.active === "contacts"
        ? contactsPanel(d.account, d.contacts ?? [])
        : d.active === "transfer"
          ? domainTransferPanel(d.account)
          : domainOverview(d.account);
  const body = `${topnav("domains")}
<p class="crumb"><a href="/panel/domains">Dominios</a> › <b>${esc(d.account.label)}</b></p>
<div class="ctx"><nav class="side">${side}</nav><section class="content">${content}</section></div>`;
  return layout(esc(d.account.label), d.brandName, body);
}

function domainOverview(account: WebAccountView): string {
  return `<div class="card"><h2>Resumen del dominio</h2>
<table>
<tr><td class="muted">Dominio</td><td><code>${esc(account.externalRef ?? account.label)}</code></td></tr>
<tr><td class="muted">Estado</td><td><span class="pill">${esc(account.status)}</span></td></tr>
</table>
<p class="muted">Registro simulado (sin registrador real conectado). El editor DNS y los contactos sí persisten.</p></div>`;
}

function domainTransferPanel(account: WebAccountView): string {
  return `<div class="card"><h2>Transferencia de dominio</h2>
<p class="muted">Trae <code>${esc(account.label)}</code> desde otro registrador. Necesitas el <b>código EPP/Auth</b> y desbloquear el dominio en el registrador actual.</p>
<table>
<tr><td class="muted">Estado del bloqueo</td><td><span class="pill">desbloquéalo en tu registrador</span></td></tr>
<tr><td class="muted">Elegibilidad</td><td class="muted">&gt; 60 días desde el registro/última transferencia</td></tr>
</table>
<form style="margin-top:8px">
<label for="tr-epp">Código EPP / Auth</label><input id="tr-epp" type="text" placeholder="EPP-XXXX-XXXX" style="width:320px" disabled>
<div style="margin-top:10px"><button disabled>Iniciar transferencia (requiere registrador)</button></div></form>
<p class="muted">La integración con el registrador llega en una fase posterior.</p></div>`;
}

function contactsPanel(account: WebAccountView, contacts: ContactProfile[]): string {
  const rows = contacts.length
    ? contacts
        .map(
          (c) =>
            `<tr><td>${esc(c.name)}</td><td><code>${esc(c.email)}</code></td><td class="muted">${esc(c.phone)}</td>` +
            `<td style="text-align:right"><form method="post" action="/panel/domains/${account.id}/contacts/${encodeURIComponent(c.name)}/delete" onsubmit="return confirm('¿Borrar contacto?')"><button class="danger">Borrar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="muted">Sin perfiles de contacto. Crea el primero abajo.</td></tr>`;
  return `<div class="card"><h2>Perfiles de contacto (${contacts.length})</h2>
<table><thead><tr><th>Nombre</th><th>Email</th><th>Teléfono</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Crear perfil de contacto</h2>
<form method="post" action="/panel/domains/${account.id}/contacts">
<label>Nombre</label><input name="name" type="text" placeholder="Juan Pérez" style="width:320px" required>
<label>Email</label><input name="email" type="email" placeholder="juan@correo.com" style="width:320px" required>
<label>Teléfono (opcional)</label><input name="phone" type="text" placeholder="+51 999 999 999" style="width:320px">
<div style="margin-top:12px"><button>Crear contacto</button></div></form></div>`;
}

// ── Módulo "VPS" (panel de cliente) ────────────────────────────────────────────

/** Nivel 2: listado de instancias VPS. */
export function vpsIndexView(d: {
  brandName: string;
  role: string;
  tenantId: string;
  accounts: WebAccountView[];
  locale?: Locale;
}): string {
  const lc = d.locale ?? "es";
  const rows = d.accounts.length
    ? d.accounts
        .map(
          (a) =>
            `<tr><td><a href="/panel/vps/${a.id}">${esc(a.label)}</a></td><td><span class="pill">${esc(a.status)}</span></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="2" class="muted">${t(lc, "vps.empty")}</td></tr>`;
  const starter =
    d.accounts.length === 0
      ? `<div class="card"><h2>${t(lc, "start.title")}</h2>
<p class="muted">${t(lc, "vps.start")}</p>
<form method="post" action="/panel/vps/sample"><button>${t(lc, "vps.startBtn")}</button></form></div>`
      : "";
  const body = `${topnav("vps", lc, isAdminRole(d.role))}
<h1>${t(lc, "nav.vps")}</h1>
<p class="muted">${t(lc, "vps.desc")}</p>
<div class="card"><h2>${t(lc, "vps.all")} (${d.accounts.length})</h2>
<table><thead><tr><th>${t(lc, "vps.col")}</th><th>${t(lc, "col.status")}</th></tr></thead><tbody>${rows}</tbody></table></div>
${starter}`;
  return layout(t(lc, "nav.vps"), d.brandName, body, lc);
}

/** Nivel 3: instancia seleccionada — sidebar contextual + submódulo. */
export function vpsContextView(d: {
  brandName: string;
  account: WebAccountView;
  active: string;
  instance: VpsInstance;
  backups?: VpsBackup[];
  firewall?: FirewallRule[];
  sshKeys?: SshKey[];
}): string {
  const side = VPS_SUBMODULES.map((s) => {
    if (s.key === d.active) return `<span class="sm active">${s.label}</span>`;
    if (!s.ready) return `<span class="sm muted">${s.label}<span class="soon">pronto</span></span>`;
    return `<a class="sm" href="/panel/vps/${d.account.id}?m=${s.key}">${s.label}</a>`;
  }).join("");
  const content =
    d.active === "os"
      ? vpsOsPanel(d.account, d.instance)
      : d.active === "access"
        ? vpsAccessPanel(d.account, d.instance, d.sshKeys ?? [])
        : d.active === "backups"
          ? vpsBackupsPanel(d.account, d.backups ?? [])
          : d.active === "firewall"
            ? vpsFirewallPanel(d.account, d.firewall ?? [])
            : vpsOverview(d.account, d.instance);
  const body = `${topnav("vps")}
<p class="crumb"><a href="/panel/vps">VPS</a> › <b>${esc(d.account.label)}</b></p>
<div class="ctx"><nav class="side">${side}</nav><section class="content">${content}</section></div>`;
  return layout(esc(d.account.label), d.brandName, body);
}

function powerBadge(power: string): string {
  return power === "running"
    ? '<span class="pill" style="background:#ecfdf5;color:#059669;border-color:#a7f3d0">● encendida</span>'
    : '<span class="pill" style="background:#f3f4f6;color:#6b7280;border-color:#e5e7eb">○ apagada</span>';
}

function vpsOverview(account: WebAccountView, inst: VpsInstance): string {
  return `<div class="card"><h2>Estado de la instancia ${powerBadge(inst.power)}</h2>
<form method="post" action="/panel/vps/${account.id}/power" style="margin:8px 0 4px">
<button name="action" value="start">Encender</button>
<button name="action" value="reboot" style="background:#0b1b34;margin-left:6px">Reiniciar</button>
<button name="action" value="stop" class="danger" style="margin-left:6px">Apagar</button>
</form></div>
<div class="card"><h2>Recursos</h2>
<table>
<tr><td class="muted">Hostname</td><td><code>${esc(inst.hostname)}</code></td></tr>
<tr><td class="muted">IP</td><td><code>${esc(inst.ip)}</code></td></tr>
<tr><td class="muted">Región</td><td>${esc(inst.region)}</td></tr>
<tr><td class="muted">Sistema operativo</td><td>${esc(inst.os)}</td></tr>
<tr><td class="muted">vCPU</td><td>${inst.vcpu}</td></tr>
<tr><td class="muted">Memoria</td><td>${inst.ramMb} MB</td></tr>
<tr><td class="muted">Disco</td><td>${inst.diskGb} GB</td></tr>
</table></div>`;
}

function vpsOsPanel(account: WebAccountView, inst: VpsInstance): string {
  const opts = VPS_TEMPLATES.map(
    (t) => `<option value="${t.key}"${t.key === inst.os ? " selected" : ""}>${esc(t.name)}</option>`,
  ).join("");
  return `<div class="card"><h2>Sistema operativo actual</h2>
<p><code>${esc(inst.os)}</code></p></div>
<div class="card"><h2>Reinstalar OS / plantilla</h2>
<p class="muted">Reinstalar borra el contenido del disco (simulado).</p>
<form method="post" action="/panel/vps/${account.id}/reinstall" onsubmit="return confirm('¿Reinstalar la instancia?')">
<label>Plantilla</label><select name="os">${opts}</select>
<div style="margin-top:12px"><button>Reinstalar</button></div></form></div>`;
}

function vpsAccessPanel(account: WebAccountView, inst: VpsInstance, sshKeys: SshKey[]): string {
  const preview = (k: SshKey) => {
    const parts = k.publicKey.trim().split(/\s+/);
    return `${esc(parts[0] ?? "")} …${esc((parts[1] ?? "").slice(-16))}`;
  };
  const rows = sshKeys.length
    ? sshKeys
        .map(
          (k) =>
            `<tr><td>${esc(k.name)}</td><td><code>${preview(k)}</code></td>` +
            `<td style="text-align:right"><form method="post" action="/panel/vps/${account.id}/ssh-keys/${encodeURIComponent(k.id)}/delete" style="display:inline" onsubmit="return confirm('¿Quitar la clave ${esc(k.name)}?')"><button class="danger">Quitar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="3" class="muted">Sin claves. Añade tu clave pública abajo para poder conectarte.</td></tr>`;
  return `<div class="card"><h2>Conexión SSH</h2>
<p class="muted">Conéctate con tu propio cliente SSH (ligero: sin terminal en el servidor). Copia el comando:</p>
<p><code>ssh root@${esc(inst.ip)}</code></p></div>
<div class="card"><h2>Claves SSH (${sshKeys.length})</h2>
<p class="muted">Las claves se instalan en el Nodo (authorized_keys) al conectar el agente. Añade tu clave <b>pública</b>.</p>
<table><thead><tr><th>Nombre</th><th>Clave</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Añadir clave SSH</h2>
<form method="post" action="/panel/vps/${account.id}/ssh-keys">
<label for="sk-name">Nombre</label><input id="sk-name" name="name" type="text" placeholder="mi-laptop" style="width:320px" required>
<label for="sk-key">Clave pública</label><textarea id="sk-key" name="publicKey" rows="3" placeholder="ssh-ed25519 AAAA… usuario@host" style="width:100%;box-sizing:border-box;font-family:ui-monospace,monospace;font-size:12px" required></textarea>
<div style="margin-top:12px"><button>Añadir clave</button></div></form></div>`;
}

function vpsBackupsPanel(account: WebAccountView, backups: VpsBackup[]): string {
  const rows = backups.length
    ? backups
        .map((b) => `<tr><td class="muted">${esc(b.createdAt.slice(0, 19).replace("T", " "))}</td><td>${esc(b.note || "—")}</td></tr>`)
        .join("")
    : `<tr><td colspan="2" class="muted">Sin backups. Crea el primero abajo.</td></tr>`;
  return `<div class="card"><h2>Backups (${backups.length})</h2>
<table><thead><tr><th>Fecha</th><th>Nota</th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Crear backup</h2>
<form method="post" action="/panel/vps/${account.id}/backups">
<label for="bk-note">Nota (opcional)</label><input id="bk-note" name="note" type="text" placeholder="antes de actualizar" style="width:320px">
<div style="margin-top:12px"><button>Crear backup</button></div></form></div>`;
}

function vpsFirewallPanel(account: WebAccountView, rules: FirewallRule[]): string {
  const rows = rules.length
    ? rules
        .map(
          (r) =>
            `<tr><td><code>${esc(r.port)}</code></td><td>${esc(r.action)}</td><td class="muted">${esc(r.source)}</td>` +
            `<td style="text-align:right"><form method="post" action="/panel/vps/${account.id}/firewall/${encodeURIComponent(r.id)}/delete" style="display:inline"><button class="danger">Borrar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="muted">Sin reglas. Añade la primera abajo.</td></tr>`;
  return `<div class="card"><h2>Reglas de firewall (${rules.length})</h2>
<table><thead><tr><th>Puerto</th><th>Acción</th><th>Origen</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Añadir regla</h2>
<form method="post" action="/panel/vps/${account.id}/firewall">
<label for="fw-port">Puerto</label><input id="fw-port" name="port" type="text" placeholder="22, 80, 443" style="width:160px" required>
<label for="fw-action">Acción</label><select id="fw-action" name="action"><option value="allow">permitir</option><option value="deny">denegar</option></select>
<label for="fw-src">Origen (CIDR o any)</label><input id="fw-src" name="source" type="text" value="any" style="width:200px">
<div style="margin-top:12px"><button>Añadir regla</button></div></form></div>`;
}

// ── Módulo "Object Storage" (panel de cliente; docs/15, D-013) ────────────────

export function storageIndexView(d: {
  brandName: string;
  role: string;
  tenantId: string;
  accounts: WebAccountView[];
  locale?: Locale;
}): string {
  const lc = d.locale ?? "es";
  const rows = d.accounts.length
    ? d.accounts
        .map(
          (a) =>
            `<tr><td><a href="/panel/storage/${a.id}">${esc(a.label)}</a></td><td><span class="pill">${esc(a.status)}</span></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="2" class="muted">${t(lc, "storage.empty")}</td></tr>`;
  const starter =
    d.accounts.length === 0
      ? `<div class="card"><h2>${t(lc, "start.title")}</h2>
<p class="muted">${t(lc, "storage.start")}</p>
<form method="post" action="/panel/storage/sample"><button>${t(lc, "storage.startBtn")}</button></form></div>`
      : "";
  const body = `${topnav("storage", lc, isAdminRole(d.role))}
<h1>${t(lc, "nav.storage")}</h1>
<p class="muted">${t(lc, "storage.desc")}</p>
<div class="card"><h2>${t(lc, "storage.all")} (${d.accounts.length})</h2>
<table><thead><tr><th>${t(lc, "storage.col")}</th><th>${t(lc, "col.status")}</th></tr></thead><tbody>${rows}</tbody></table></div>
${starter}`;
  return layout(t(lc, "nav.storage"), d.brandName, body, lc);
}

/** Nivel 3: espacio seleccionado — sidebar contextual + submódulo. */
export function storageContextView(d: {
  brandName: string;
  account: WebAccountView;
  active: string;
  info: StorageInfo;
  buckets?: Bucket[];
  keys?: AccessKey[];
  newKey?: NewAccessKey;
  bucketQuota?: { used: number; limit: number | null };
}): string {
  const side = STORAGE_SUBMODULES.map((s) => {
    if (s.key === d.active) return `<span class="sm active">${s.label}</span>`;
    return `<a class="sm" href="/panel/storage/${d.account.id}?m=${s.key}">${s.label}</a>`;
  }).join("");
  const content =
    d.active === "connect"
      ? connectPanel(d.info)
      : d.active === "keys"
        ? keysPanel(d.account, d.keys ?? [], d.newKey)
        : bucketsPanel(d.account, d.buckets ?? [], d.info, d.bucketQuota);
  const body = `${topnav("storage")}
<p class="crumb"><a href="/panel/storage">Object Storage</a> › <b>${esc(d.account.label)}</b></p>
<div class="ctx"><nav class="side">${side}</nav><section class="content">${content}</section></div>`;
  return layout(esc(d.account.label), d.brandName, body);
}

function accessBadge(access: string): string {
  return access === "public"
    ? '<span class="pill" style="background:#fffbeb;color:#b45309;border-color:#fde68a">● público</span>'
    : '<span class="pill" style="background:#eff6ff;color:var(--brand);border-color:#bfdbfe">○ privado</span>';
}

function bucketsPanel(
  account: WebAccountView,
  buckets: Bucket[],
  info: StorageInfo,
  quota?: { used: number; limit: number | null },
): string {
  const rows = buckets.length
    ? buckets
        .map((b) => {
          const toggle = b.access === "public" ? "private" : "public";
          const toggleLabel = b.access === "public" ? "Hacer privado" : "Hacer público";
          return (
            `<tr><td><code>${esc(b.name)}</code></td><td>${accessBadge(b.access)}</td>` +
            `<td class="muted">${b.objects}</td><td class="muted">${esc(formatBytes(b.sizeBytes))}</td>` +
            `<td style="text-align:right">` +
            `<form method="post" action="/panel/storage/${account.id}/buckets/${encodeURIComponent(b.name)}/access" style="display:inline">` +
            `<input type="hidden" name="access" value="${toggle}"><button>${toggleLabel}</button></form> ` +
            `<form method="post" action="/panel/storage/${account.id}/buckets/${encodeURIComponent(b.name)}/delete" style="display:inline" onsubmit="return confirm('¿Borrar el bucket ${esc(b.name)}? Se perderían sus objetos.')"><button class="danger">Borrar</button></form>` +
            `</td></tr>`
          );
        })
        .join("")
    : `<tr><td colspan="5" class="muted">Sin buckets. Crea el primero abajo.</td></tr>`;
  const q = quotaCounter(buckets.length, quota);
  const createCard = q.atLimit
    ? `<div class="card"><h2>Crear bucket</h2><p class="muted">Has alcanzado el límite de tu plan (${q.limit} buckets). Mejora el plan para crear más.</p></div>`
    : `<div class="card"><h2>Crear bucket</h2>
<p class="muted">Sube y baja objetos con tu propia herramienta S3 (aws-cli, SDK, rclone) — el panel solo gestiona los buckets (ultra liviano).</p>
<form method="post" action="/panel/storage/${account.id}/buckets">
<label for="bk-name">Nombre</label><input id="bk-name" name="name" type="text" placeholder="mis-archivos" pattern="[a-z0-9][a-z0-9-]{1,61}[a-z0-9]" title="minúsculas, números y guiones (3-63)" style="width:320px" required>
<label for="bk-access">Acceso</label><select id="bk-access" name="access"><option value="private">privado</option><option value="public">público</option></select>
<div style="margin-top:12px"><button>Crear bucket</button></div></form></div>`;
  return `<div class="card"><h2>Buckets (${q.text})</h2>
<table><thead><tr><th>Nombre</th><th>Acceso</th><th>Objetos</th><th>Tamaño</th><th></th></tr></thead><tbody>${rows}</tbody></table>
<p class="muted" style="margin-top:10px">Endpoint S3: <code>${esc(info.endpoint)}</code> · región <code>${esc(info.region)}</code></p></div>
${createCard}`;
}

function connectPanel(info: StorageInfo): string {
  return `<div class="card"><h2>Conexión S3</h2>
<p class="muted">Tu espacio es compatible con S3. Conéctate con cualquier cliente/SDK.</p>
<table>
<tr><td class="muted">Endpoint</td><td><code>${esc(info.endpoint)}</code></td></tr>
<tr><td class="muted">Región</td><td><code>${esc(info.region)}</code></td></tr>
<tr><td class="muted">Proveedor</td><td>${esc(info.provider)}</td></tr>
</table></div>
<div class="card"><h2>Ejemplo (aws-cli)</h2>
<p><code>aws --endpoint-url ${esc(info.endpoint)} s3 ls</code></p>
<p class="muted">Genera tus credenciales en la pestaña <b>Claves de acceso</b> y úsalas como access key / secret de S3.</p></div>`;
}

function keysPanel(account: WebAccountView, keys: AccessKey[], newKey?: NewAccessKey): string {
  const banner = newKey
    ? `<div class="card" style="border-color:#fca5a5;background:#fef2f2">
<h2 style="color:#b91c1c">Clave creada — cópiala ahora ⚠️</h2>
<p class="muted">El <b>secreto se muestra una sola vez</b>; no se puede recuperar después.</p>
<table>
<tr><td class="muted">Access key ID</td><td><code>${esc(newKey.accessKeyId)}</code></td></tr>
<tr><td class="muted">Secret access key</td><td><code>${esc(newKey.secretAccessKey)}</code></td></tr>
</table></div>`
    : "";
  const rows = keys.length
    ? keys
        .map(
          (k) =>
            `<tr><td><code>${esc(k.accessKeyId)}</code></td><td class="muted">${esc(k.createdAt.slice(0, 19).replace("T", " "))}</td>` +
            `<td style="text-align:right"><form method="post" action="/panel/storage/${account.id}/keys/${encodeURIComponent(k.accessKeyId)}/delete" style="display:inline" onsubmit="return confirm('¿Revocar la clave ${esc(k.accessKeyId)}? Las apps que la usen dejarán de funcionar.')"><button class="danger">Revocar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="3" class="muted">Sin claves. Crea una para conectarte por S3.</td></tr>`;
  return `${banner}
<div class="card"><h2>Claves de acceso (${keys.length})</h2>
<p class="muted">Credenciales S3 del espacio. El secreto se guarda cifrado y solo se ve al crearlo.</p>
<table><thead><tr><th>Access key ID</th><th>Creada</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Crear clave de acceso</h2>
<form method="post" action="/panel/storage/${account.id}/keys">
<div><button>Crear clave de acceso</button></div></form></div>`;
}

// ── Infraestructura (owner/reseller): registrar Nodos y atacharlos a recursos ──

export function infraView(d: {
  brandName: string;
  locale?: Locale;
  nodes: { id: string; name: string; region: string | null; agentUrl: string | null; status: string; capabilities: string[] }[];
  attachables: { id: string; label: string; kind: string }[];
  message?: string;
}): string {
  const lc = d.locale ?? "es";
  const statusPill = (s: string) =>
    s === "online"
      ? '<span class="pill" style="background:#ecfdf5;color:#059669;border-color:#a7f3d0">online</span>'
      : s === "offline"
        ? '<span class="pill" style="background:#fef2f2;color:#b91c1c;border-color:#fecaca">offline</span>'
        : `<span class="pill">${esc(s)}</span>`;
  const rows = d.nodes.length
    ? d.nodes
        .map(
          (n) =>
            `<tr><td><code>${esc(n.name)}</code><div class="muted" style="font-size:12px">${esc(n.agentUrl ?? "")}</div></td><td>${esc(n.region ?? "—")}</td><td class="muted">${esc(n.capabilities.join(", ") || "—")}</td><td>${statusPill(n.status)}</td>` +
            `<td style="text-align:right"><form method="post" action="/panel/infra/nodes/${n.id}/ping" style="display:inline"><button>Ping</button></form> ` +
            `<form method="post" action="/panel/infra/nodes/${n.id}/delete" style="display:inline" onsubmit="return confirm('¿Borrar nodo?')"><button class="danger">Borrar</button></form></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="5" class="muted">No hay nodos registrados. Registra uno abajo.</td></tr>`;
  const msg = d.message ? `<p class="muted">${esc(d.message)}</p>` : "";
  const resOpts = d.attachables.map((r) => `<option value="${r.id}">[${esc(r.kind)}] ${esc(r.label)}</option>`).join("");
  const nodeOpts = d.nodes.map((n) => `<option value="${n.id}">${esc(n.name)}</option>`).join("");
  const attachCard =
    d.nodes.length && d.attachables.length
      ? `<div class="card"><h2>Atachar un nodo a un recurso</h2>
<p class="muted">Atachar activa el agente real: las operaciones de ese recurso pasan a ejecutarse en el nodo (en vez de la persistencia demo).</p>
<form method="post" action="/panel/infra/attach">
<label for="at-res">Recurso</label><select id="at-res" name="resourceId">${resOpts}</select>
<label for="at-node">Nodo</label><select id="at-node" name="nodeId">${nodeOpts}</select>
<div style="margin-top:12px"><button>Atachar</button></div></form></div>`
      : "";
  const body = `${topnav("infra", lc, true)}
<p class="crumb"><a href="/panel">${t(lc, "nav.home")}</a> › <b>Infraestructura</b></p>
<h1>Infraestructura — Nodos</h1>
<p class="muted">Registra servidores con el agente para aprovisionar de verdad. Cada nodo expone su <code>agentUrl</code> + token; las capacidades dicen qué tipos de servicio puede atender.</p>
${msg}
<div class="card" style="border-color:#bfdbfe;background:#eff6ff"><h2>📊 ¿Qué VPS comprar?</h2>
<p class="muted">Compara precios de Hetzner, Contabo, DigitalOcean y más, y mira <b>cuántos clientes (WordPress/Laravel/…) entra cada plan</b> y el <b>costo por cliente</b>.</p>
<p><a class="qbtn" href="/panel/capacity">Ver catálogo de proveedores y capacidad →</a></p></div>
<div class="card"><h2>Nodos (${d.nodes.length})</h2>
<table><thead><tr><th>Nodo</th><th>Región</th><th>Capacidades</th><th>Estado</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
${attachCard}
<div class="card"><h2>Registrar un nodo</h2>
<form method="post" action="/panel/infra/nodes">
<label for="nd-name">Nombre</label><input id="nd-name" name="name" type="text" placeholder="nodo-lima-1" style="width:320px" required>
<label for="nd-region">Región (opcional)</label><input id="nd-region" name="region" type="text" placeholder="sa-east-1" style="width:320px">
<label for="nd-url">Agent URL</label><input id="nd-url" name="agentUrl" type="url" placeholder="https://mi-servidor:8443" style="width:320px" required>
<label for="nd-tok">Agent token</label><input id="nd-tok" name="agentToken" type="text" placeholder="token del agente" style="width:320px" required>
<label>Capacidades</label>
<div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:4px">
<label style="display:inline;font-size:14px"><input type="checkbox" name="cap_web" checked> web</label>
<label style="display:inline;font-size:14px"><input type="checkbox" name="cap_email"> email</label>
<label style="display:inline;font-size:14px"><input type="checkbox" name="cap_db"> db</label>
<label style="display:inline;font-size:14px"><input type="checkbox" name="cap_dns"> dns</label>
</div>
<div style="margin-top:12px"><button>Registrar nodo</button></div></form></div>`;
  return layout("Infraestructura", d.brandName, body, lc);
}

// ── Catálogo de proveedores VPS + planificador de capacidad (owner/reseller) ───

export function capacityView(d: {
  brandName: string;
  locale?: Locale;
  rows: CapacityRow[];
  assumptions: CapacityAssumptions;
  profiles: WorkloadProfile[];
  asOf: string;
}): string {
  const lc = d.locale ?? "es";
  const a = d.assumptions;
  const gb = (mb: number) => Math.round((mb / 1024) * 10) / 10;
  const bnLabel = (b: string) => (b === "ram" ? "RAM" : b === "disk" ? "disco" : "CPU");
  const profHead = d.profiles
    .map((p) => `<th title="${esc(p.label)}: ${p.ramMb} MB RAM, ${p.diskGb} GB, CPU×${p.cpuWeight}">${esc(p.label)}</th>`)
    .join("");
  const rows = d.rows
    .map((r) => {
      const cells = r.perProfile.map((pp) => `<td title="límite: ${bnLabel(pp.bottleneck)}">${pp.clients}</td>`).join("");
      const note = r.plan.note ? `<br><span class="soon">${esc(r.plan.note)}</span>` : "";
      return (
        `<tr><td><b>${esc(r.plan.provider)}</b><br><span class="muted">${esc(r.plan.plan)}</span>${note}</td>` +
        `<td>${r.plan.vcpu}</td><td>${gb(r.plan.ramMb)} GB</td><td>${r.plan.diskGb} GB</td>` +
        `<td><b>${r.plan.priceMonthly} ${esc(r.plan.currency)}</b><br><span class="muted">${esc(r.plan.traffic ?? "")}</span></td>` +
        cells +
        `<td><b>${r.costPerClient} ${esc(r.plan.currency)}</b></td></tr>`
      );
    })
    .join("");
  const legend = d.profiles
    .map((p) => `<b>${esc(p.label)}</b>: ${p.ramMb} MB · ${p.diskGb} GB · CPU×${p.cpuWeight}`)
    .join(" — ");
  const num = (id: string, name: string, val: number, hint: string) =>
    `<label for="${id}" style="display:inline;margin-right:6px">${hint}</label><input id="${id}" name="${name}" type="number" value="${val}" style="width:90px;margin-right:16px">`;
  const body = `${topnav("capacity", lc, true)}
<p class="crumb"><a href="/panel">${t(lc, "nav.home")}</a> › <a href="/panel/infra">Infraestructura</a> › <b>Capacidad y precios</b></p>
<h1>Proveedores VPS — precios y capacidad</h1>
<p class="muted">Precios de <b>referencia</b> (aprox. ${esc(d.asOf)}); varían por región/impuestos/promos — confírmalos antes de comprar. La capacidad depende de los supuestos de abajo.</p>
<div class="card"><h2>Supuestos</h2>
<form method="get" action="/panel/capacity">
${num("cap-ram", "ram", a.ramReserveMb, "Reserva RAM (MB)")}
${num("cap-disk", "disk", a.diskReserveGb, "Reserva disco (GB)")}
${num("cap-cpc", "cpc", a.clientsPerVcpu, "Clientes por vCPU")}
<button>Recalcular</button></form>
<p class="muted" style="margin-top:10px">Recursos por cliente — ${legend}.</p></div>
<div class="card"><h2>Catálogo (${d.rows.length} planes)</h2>
<div style="overflow-x:auto"><table><thead><tr><th>Proveedor / plan</th><th>vCPU</th><th>RAM</th><th>Disco</th><th>Precio/mes</th>${profHead}<th>Costo/cliente (WP)</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="muted" style="margin-top:10px">Cada número = clientes de ese tipo que entran (pasa el cursor para ver el límite: RAM/disco/CPU). "Costo/cliente" = precio ÷ WordPress que entran. Ajusta los supuestos arriba y recalcula.</p></div>`;
  return layout("Capacidad y precios", d.brandName, body, lc);
}

// ── Comercial: planes y facturas (owner/reseller) ──────────────────────────────

export function plansView(d: {
  brandName: string;
  locale?: Locale;
  plans: { id: string; name: string; price: number; currency: string; billingCycle: string; entitlements: { serviceType: string; limits: Record<string, number> }[] }[];
}): string {
  const lc = d.locale ?? "es";
  const rows = d.plans.length
    ? d.plans
        .map((p) => {
          const ents =
            p.entitlements
              .map((e) => `${esc(e.serviceType)}: ${Object.entries(e.limits).map(([k, v]) => `${k} ${v}`).join(", ")}`)
              .join(" · ") || "—";
          return `<tr><td>${esc(p.name)}</td><td>${p.price} ${esc(p.currency)} / ${esc(p.billingCycle)}</td><td class="muted">${ents}</td>` +
            `<td style="text-align:right"><form method="post" action="/panel/plans/${p.id}/subscribe" style="display:inline"><button>Contratar</button></form></td></tr>`;
        })
        .join("")
    : `<tr><td colspan="4" class="muted">Aún no tienes planes. Crea uno abajo.</td></tr>`;
  const TYPES: [string, string, string][] = [
    ["web", "Sitios web", "sitios"],
    ["email", "Emails", "buzones"],
    ["db", "Bases de datos", "bases"],
    ["dns", "DNS", "zonas"],
    ["vps", "VPS", "vCPU"],
  ];
  const capRows = TYPES.map(
    ([st, label, unit]) =>
      `<div style="display:flex;gap:8px;align-items:center;margin:4px 0"><label style="display:inline;min-width:160px"><input type="checkbox" name="cap_${st}"> ${esc(label)}</label><input name="limit_${st}" type="number" value="0" style="width:120px" aria-label="límite ${esc(unit)}"> <span class="muted">${esc(unit)}</span></div>`,
  ).join("");
  const body = `${topnav("plans", lc, true)}
<p class="crumb"><a href="/panel">${t(lc, "nav.home")}</a> › <b>Planes</b></p>
<h1>Planes</h1>
<p class="muted">Define qué vendes: precio, ciclo y límites (entitlements) por tipo de servicio.</p>
<div class="card"><h2>Tus planes (${d.plans.length})</h2>
<table><thead><tr><th>Plan</th><th>Precio</th><th>Incluye</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><h2>Crear plan</h2>
<form method="post" action="/panel/plans">
<label for="pl-name">Nombre</label><input id="pl-name" name="name" type="text" placeholder="Negocio" style="width:320px" required>
<div style="display:flex;gap:12px;flex-wrap:wrap">
<div><label for="pl-price">Precio</label><input id="pl-price" name="price" type="number" value="0" style="width:120px"></div>
<div><label for="pl-cur">Moneda</label><input id="pl-cur" name="currency" type="text" value="PEN" style="width:90px"></div>
<div><label for="pl-cyc">Ciclo</label><select id="pl-cyc" name="billingCycle"><option value="monthly">mensual</option><option value="yearly">anual</option><option value="one_time">único</option></select></div>
</div>
<label style="margin-top:10px">Incluye (marca + límite)</label>
${capRows}
<div style="margin-top:12px"><button>Crear plan</button></div></form></div>`;
  return layout("Planes", d.brandName, body, lc);
}

export function invoicesView(d: {
  brandName: string;
  locale?: Locale;
  role: string;
  invoices: { id: string; amount: number; currency: string; status: string; subscriptionId: string | null }[];
  pendingInvoiceIds?: string[];
  rejectedInvoiceIds?: string[];
  pendingProofs?: { id: string; invoiceId: string; amount: number; currency: string; mime: string; note: string | null; createdAt: string }[];
  paymentInstructions?: string;
}): string {
  const lc = d.locale ?? "es";
  const admin = isAdminRole(d.role);
  const pending = new Set(d.pendingInvoiceIds ?? []);
  const rejected = new Set(d.rejectedInvoiceIds ?? []);
  const statusPill = (s: string) =>
    s === "paid"
      ? '<span class="pill" style="background:#ecfdf5;color:#059669;border-color:#a7f3d0">pagada</span>'
      : s === "open" || s === "draft"
        ? '<span class="pill" style="background:#fffbeb;color:#b45309;border-color:#fde68a">abierta</span>'
        : `<span class="pill">${esc(s)}</span>`;
  // Acción por factura según rol y si ya tiene comprobante en revisión.
  const action = (i: { id: string; status: string; amount: number; currency: string }): string => {
    if (i.status === "paid") return "—";
    if (pending.has(i.id)) return '<span class="pill" style="background:#eff6ff;color:#1d4ed8;border-color:#bfdbfe">⏳ en revisión</span>';
    if (admin) {
      return `<form method="post" action="/panel/invoices/${i.id}/pay" style="display:inline"><button>Marcar pagada</button></form>`;
    }
    // Cliente: pagar por transferencia subiendo un comprobante (foto/PDF).
    const rejNote = rejected.has(i.id)
      ? `<p style="color:#b91c1c;margin:6px 0">❌ Tu comprobante fue rechazado. Súbelo de nuevo.</p>`
      : "";
    const summary = rejected.has(i.id) ? "Reintentar transferencia" : "Pagar por transferencia";
    return `<details${rejected.has(i.id) ? " open" : ""}><summary style="cursor:pointer;color:var(--brand)">${summary}</summary>
${rejNote}<form method="post" action="/panel/invoices/${i.id}/proof" enctype="multipart/form-data" style="margin-top:8px">
<input type="file" name="file" accept="image/*,application/pdf" required>
<input name="note" type="text" placeholder="Nº de operación / banco (opcional)" style="width:240px;display:block;margin:8px 0">
<button>Enviar comprobante (${i.amount} ${esc(i.currency)})</button></form></details>`;
  };
  const rows = d.invoices.length
    ? d.invoices
        .map(
          (i) =>
            `<tr><td><code>${esc(i.id.slice(0, 8))}…</code></td><td>${i.amount} ${esc(i.currency)}</td><td>${statusPill(i.status)}</td>` +
            `<td style="text-align:right">${action(i)}</td></tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="muted">Sin facturas todavía.</td></tr>`;

  // Cola de revisión (solo admin): comprobantes subidos por clientes.
  const proofs = d.pendingProofs ?? [];
  const reviewCard =
    admin && proofs.length
      ? `<div class="card"><h2>Comprobantes por revisar (${proofs.length})</h2>
<p class="muted">Corrobora el pago en tu banco y aprueba para activar y aprovisionar lo comprado.</p>
<table><thead><tr><th>Factura</th><th>Importe</th><th>Nota</th><th>Archivo</th><th></th></tr></thead><tbody>${proofs
          .map(
            (p) =>
              `<tr><td><code>${esc(p.invoiceId.slice(0, 8))}…</code></td><td>${p.amount} ${esc(p.currency)}</td>` +
              `<td class="muted">${esc(p.note ?? "—")}</td>` +
              `<td><a href="/panel/proofs/${p.id}/file" target="_blank" rel="noopener">Ver ↗</a></td>` +
              `<td style="text-align:right"><form method="post" action="/panel/proofs/${p.id}/approve" style="display:inline"><button>Aprobar</button></form> ` +
              `<form method="post" action="/panel/proofs/${p.id}/reject" style="display:inline" onsubmit="return confirm('¿Rechazar el comprobante?')"><button class="danger">Rechazar</button></form></td></tr>`,
          )
          .join("")}</tbody></table></div>`
      : "";

  const instr = d.paymentInstructions ?? "";
  // Admin: edita los datos bancarios que verán sus clientes.
  const instrCardAdmin = admin
    ? `<div class="card"><h2>Datos para transferencias</h2>
<p class="muted">Lo que escribas aquí lo verán tus clientes al pagar por transferencia (banco, cuenta, CCI, Yape/PLIN, titular).</p>
<form method="post" action="/panel/invoices/instructions">
<textarea name="body" rows="4" style="width:100%;box-sizing:border-box;font-family:inherit" placeholder="BCP Cuenta 123-456 · CCI 002-123... · Titular: Mi Empresa SAC · Yape 999888777">${esc(instr)}</textarea>
<div style="margin-top:10px"><button>Guardar datos</button></div></form></div>`
    : "";
  // Cliente: ve los datos bancarios si los hay y tiene facturas abiertas.
  const hasOpen = d.invoices.some((i) => i.status === "open" || i.status === "draft");
  const instrCardCustomer =
    !admin && instr && hasOpen
      ? `<div class="card"><h2>Datos para la transferencia</h2>
<p class="muted">Transfiere a esta cuenta y luego sube tu comprobante en la factura.</p>
<pre style="white-space:pre-wrap;font-family:inherit;margin:0;background:#f7f8fa;border:1px solid #e5e7eb;border-radius:8px;padding:12px">${esc(instr)}</pre></div>`
      : "";

  const intro = admin
    ? `Aprueba un comprobante (o marca pagada manualmente) para activar la suscripción y aprovisionar el plan.`
    : `Paga tus facturas por <b>transferencia</b>: sube una foto o PDF del comprobante; un administrador lo revisa y activa tu servicio.`;
  const body = `${topnav("invoices", lc, admin)}
<p class="crumb"><a href="/panel">${t(lc, "nav.home")}</a> › <b>Facturas</b></p>
<h1>Facturas</h1>
<p class="muted">${intro}</p>
${reviewCard}
${instrCardCustomer}
<div class="card"><h2>Facturas (${d.invoices.length})</h2>
<table><thead><tr><th>Factura</th><th>Importe</th><th>Estado</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
${instrCardAdmin}`;
  return layout("Facturas", d.brandName, body, lc);
}

// ── Equipo: invitaciones de clientes y resellers (owner/reseller) ──────────────

export function teamView(d: {
  brandName: string;
  locale?: Locale;
  members: { email: string; role: string; tenantId: string }[];
  invites: { email: string; role: string; tenantId: string; used: boolean }[];
  message?: string;
}): string {
  const lc = d.locale ?? "es";
  const roleLbl = (r: string) =>
    r === "owner_admin" ? "Owner" : r === "reseller_admin" ? "Reseller" : r === "customer" ? "Cliente" : r;
  const memberRows = d.members.length
    ? d.members
        .map(
          (m) =>
            `<tr><td><code>${esc(m.email)}</code></td><td>${esc(roleLbl(m.role))}</td><td><code>${esc(m.tenantId.slice(0, 8))}…</code></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="3" class="muted">Solo tú por ahora.</td></tr>`;
  const pending = d.invites.filter((i) => !i.used);
  const inviteRows = pending.length
    ? pending
        .map((i) => `<tr><td><code>${esc(i.email)}</code></td><td>${esc(roleLbl(i.role))}</td><td class="muted">pendiente</td></tr>`)
        .join("")
    : `<tr><td colspan="3" class="muted">Sin invitaciones pendientes.</td></tr>`;
  const msg = d.message ? `<p class="muted">${esc(d.message)}</p>` : "";
  const body = `${topnav("team", lc, true)}
<p class="crumb"><a href="/panel">${t(lc, "nav.home")}</a> › <b>Equipo</b></p>
<h1>Equipo</h1>
<p class="muted">Invita clientes (se unen a tu tenant) o resellers (con su propio sub-tenant de marca blanca). Al registrarse con el email invitado, se unen automáticamente.</p>
${msg}
<div class="card"><h2>Miembros (${d.members.length})</h2>
<table><thead><tr><th>Email</th><th>Rol</th><th>Tenant</th></tr></thead><tbody>${memberRows}</tbody></table></div>
<div class="card"><h2>Invitaciones pendientes (${pending.length})</h2>
<table><thead><tr><th>Email</th><th>Rol</th><th>Estado</th></tr></thead><tbody>${inviteRows}</tbody></table></div>
<div class="card"><h2>Invitar cliente</h2>
<form method="post" action="/panel/team/invite-customer">
<label for="ic-email">Email del cliente</label><input id="ic-email" name="email" type="email" placeholder="cliente@correo.com" style="width:320px" required>
<div style="margin-top:12px"><button>Invitar cliente</button></div></form></div>
<div class="card"><h2>Invitar reseller</h2>
<form method="post" action="/panel/team/invite-reseller">
<label for="ir-name">Nombre del reseller</label><input id="ir-name" name="name" type="text" placeholder="Hosting de Ana" style="width:320px" required>
<label for="ir-email">Email del reseller</label><input id="ir-email" name="email" type="email" placeholder="ana@correo.com" style="width:320px" required>
<div style="margin-top:12px"><button>Invitar reseller</button></div></form></div>`;
  return layout("Equipo", d.brandName, body, lc);
}

// ── White-label: marca del tenant (owner/reseller) ─────────────────────────────

export function brandView(d: {
  brandName: string;
  locale?: Locale;
  current?: {
    displayName: string;
    locale: string;
    supportEmail: string | null;
    panelDomain?: string | null;
    logoUrl?: string | null;
    primaryColor?: string | null;
  };
}): string {
  const lc = d.locale ?? "es";
  const dn = d.current?.displayName ?? "";
  const se = d.current?.supportEmail ?? "";
  const cl = d.current?.locale ?? "es";
  const dom = d.current?.panelDomain ?? "";
  const logo = d.current?.logoUrl ?? "";
  const color = d.current?.primaryColor ?? "#2563eb";
  const opt = (v: string, label: string) => `<option value="${v}"${cl === v ? " selected" : ""}>${label}</option>`;
  const body = `${topnav("brand", lc, true)}
<p class="crumb"><a href="/panel">${t(lc, "nav.home")}</a> › <b>Marca</b></p>
<h1>Marca (white-label)</h1>
<p class="muted">Tu marca aplica a ti y a tus clientes/resellers: el nombre, el logo, el color y el dominio reemplazan a "Paneli" en el panel.</p>
<div class="card"><h2>Identidad</h2>
<form method="post" action="/panel/brand">
<label for="b-name">Nombre de marca</label><input id="b-name" name="displayName" type="text" value="${esc(dn)}" placeholder="Mi Hosting" style="width:320px" required>
<label for="b-email">Email de soporte (opcional)</label><input id="b-email" name="supportEmail" type="email" value="${esc(se)}" placeholder="soporte@mimarca.com" style="width:320px">
<label for="b-loc">Idioma por defecto</label><select id="b-loc" name="locale">${opt("es", "Español")}${opt("en", "English")}</select>
<h2 style="margin-top:18px">Diseño</h2>
<label for="b-logo">Logo (URL https, opcional)</label><input id="b-logo" name="logoUrl" type="url" value="${esc(logo)}" placeholder="https://mimarca.com/logo.svg" style="width:420px">
<label for="b-color">Color principal</label><input id="b-color" name="primaryColor" type="color" value="${esc(color)}" style="width:64px;height:38px;padding:2px">
<h2 style="margin-top:18px">Dominio del panel</h2>
<label for="b-dom">Dominio o subdominio propio (opcional)</label><input id="b-dom" name="panelDomain" type="text" value="${esc(dom)}" placeholder="panel.mimarca.com" style="width:320px">
<p class="muted">Apunta ese host (CNAME) al panel y verifícalo en Cloudflare for SaaS. Mientras tanto, tus clientes entran por la URL estándar — igual ya verán tu nombre, logo y color.</p>
<div style="margin-top:12px"><button>Guardar marca</button></div></form></div>`;
  return layout("Marca", d.brandName, body, lc);
}
