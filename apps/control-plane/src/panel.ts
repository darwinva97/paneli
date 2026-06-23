/**
 * Vistas del panel (server-rendered, puras → testeables). Role-aware: owner ve
 * todo, reseller su subárbol, cliente lo suyo. Auth demo por cookie (better-auth
 * real pendiente). HTML con estilos inline para un solo deploy en el Worker.
 */

export interface PanelActor {
  role: string;
  tenantId: string;
}

export interface DashboardData {
  brandName: string;
  role: string;
  tenantId: string;
  scopeTenants: string[];
  subscriptions: { id: string; tenantId: string }[];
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

const STYLE = `*{box-sizing:border-box}body{font-family:system-ui,-apple-system,sans-serif;margin:0;background:#f7f8fa;color:#111827}
header{background:#0b1b34;color:#fff;padding:14px 24px;display:flex;align-items:center;justify-content:space-between}
header .brand{font-weight:700}header a{color:#fff}main{max-width:980px;margin:24px auto;padding:0 20px}
h1{font-size:20px;margin:.2em 0 .5em}.card{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:18px;margin-bottom:16px}
.card h2{font-size:14px;margin:0 0 10px;color:#0b1b34}table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:8px 6px;border-bottom:1px solid #e5e7eb}th{color:#6b7280;font-weight:600}
code{font-family:ui-monospace,monospace;font-size:12px;color:#374151}.muted{color:#6b7280;font-size:13px}
.pill{display:inline-block;background:#eff6ff;color:#2563eb;border:1px solid #bfdbfe;border-radius:999px;padding:1px 8px;font-size:12px}
input,select,button{font:inherit;padding:8px 10px;border:1px solid #e5e7eb;border-radius:8px}
button{background:#2563eb;color:#fff;border:none;cursor:pointer}label{display:block;font-size:13px;margin:10px 0 4px;color:#374151}`;

export function layout(title: string, brand: string, body: string): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — ${brand}</title><style>${STYLE}</style></head><body><header><span class="brand">${brand}</span><span class="muted" style="color:#cbd5e1">${title}</span></header><main>${body}</main></body></html>`;
}

export function loginView(brand: string): string {
  const body = `<h1>Entrar al panel</h1>
<div class="card"><form id="authf" onsubmit="return false">
<label>Correo</label><input name="email" type="email" placeholder="tucorreo@ejemplo.com" style="width:320px">
<label>Contraseña</label><input name="password" type="password" placeholder="••••••••" style="width:320px">
<div style="margin-top:14px;display:flex;gap:8px">
<button type="button" data-mode="signin">Entrar</button>
<button type="button" data-mode="signup" style="background:#0b1b34">Crear cuenta</button>
</div>
<p id="msg" class="muted"></p>
</form></div>
<p class="muted">El primer registro se vuelve <b>Owner</b>. Datos demo: <a href="/panel/seed">sembrar</a>.</p>
<script>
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
    msg.textContent='Error: '+(await r.text()).slice(0,180);
  }catch(_){msg.textContent='Error de red';}
});
</script>`;
  return layout("Login", brand, body);
}

export function dashboardView(d: DashboardData): string {
  const heading =
    d.role === "owner_admin" ? "Administración — vista global"
    : d.role === "reseller_admin" ? "Panel de Reseller"
    : "Mi panel";
  const note =
    d.role === "owner_admin" ? "Ves todos los resellers y sus clientes (directos e indirectos)."
    : d.role === "reseller_admin" ? "Ves tu propio tenant y tus clientes."
    : "Ves tus servicios.";
  const tenantRows = d.scopeTenants
    .map((t) => `<tr><td><code>${t}</code>${t === d.tenantId ? ' <span class="pill">tú</span>' : ""}</td></tr>`)
    .join("");
  const subRows = d.subscriptions.length
    ? d.subscriptions
        .map((s) => `<tr><td><code>${s.id.slice(0, 8)}…</code></td><td><code>${s.tenantId.slice(0, 8)}…</code></td></tr>`)
        .join("")
    : `<tr><td colspan="2" class="muted">Sin suscripciones todavía</td></tr>`;
  const body = `<div style="display:flex;justify-content:space-between;align-items:center">
<h1>${heading}</h1>
<span class="muted"><span class="pill">${roleLabel(d.role)}</span> · <code>${d.tenantId.slice(0, 8)}…</code> · <a href="#" onclick="fetch('/api/auth/sign-out',{method:'POST'}).then(()=>location.href='/panel/login');return false" style="color:#2563eb">salir</a></span>
</div>
<p class="muted">${note}</p>
<div class="card"><h2>Tenants en tu alcance (${d.scopeTenants.length})</h2>
<table><thead><tr><th>Tenant</th></tr></thead><tbody>${tenantRows}</tbody></table></div>
<div class="card"><h2>Clientes / suscripciones (${d.subscriptions.length})</h2>
<table><thead><tr><th>Suscripción</th><th>Tenant</th></tr></thead><tbody>${subRows}</tbody></table></div>`;
  return layout("Panel", d.brandName, body);
}
