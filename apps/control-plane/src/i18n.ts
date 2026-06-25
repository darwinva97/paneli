/**
 * i18n del panel: diccionarios es/en + `t(locale, key)`. El locale se resuelve por
 * petición (query `?lang=` → cookie → marca/brand → "es") y se persiste en cookie.
 * Cobertura v1: login, chrome (nav/footer), Inicio e índices de módulo. El
 * contenido profundo de submódulos se traduce en una iteración posterior.
 */
export type Locale = "es" | "en";

const ES = {
  "lang.label": "Idioma",
  "nav.home": "Inicio",
  "nav.sites": "Sitios web",
  "nav.emails": "Emails",
  "nav.domains": "Dominios",
  "nav.vps": "VPS",
  "action.logout": "Salir",
  "footer.tagline": "Tu plataforma de hosting",
  "login.title": "Entrar al panel",
  "login.email": "Correo",
  "login.password": "Contraseña",
  "login.signin": "Entrar",
  "login.signup": "Crear cuenta",
  "login.firstOwner": "El primer registro se vuelve Owner.",
  "login.demo": "Datos demo:",
  "login.seed": "sembrar",
  "login.error": "Error",
  "login.netError": "Error de red",
  "home.heading.owner": "Administración — vista global",
  "home.heading.reseller": "Panel de Reseller",
  "home.heading.customer": "Mi panel",
  "home.note.owner": "Ves todos los resellers y sus clientes (directos e indirectos).",
  "home.note.reseller": "Ves tu propio tenant y tus clientes.",
  "home.note.customer": "Ves tus servicios.",
  "home.quick": "Accesos rápidos",
  "home.q.sites": "Administrar sitios",
  "home.q.emails": "Administrar correo",
  "home.scope": "Tenants en tu alcance",
  "home.subs": "Clientes / suscripciones",
  "col.status": "Estado",
  "sites.desc": "Cuentas de hosting que puedes administrar. Entra a una para gestionar sus sitios.",
  "sites.all": "Todas las cuentas",
  "sites.empty": "No hay cuentas de hosting en tu alcance todavía.",
  "sites.col": "Cuenta",
  "start.title": "Empieza aquí",
  "sites.start": "Crea una cuenta de hosting de ejemplo para explorar el panel (sin Nodo real todavía).",
  "sites.startBtn": "Crear cuenta de ejemplo",
  "emails.desc": "Servicios de correo que puedes administrar. Entra a uno para gestionar sus buzones.",
  "emails.all": "Todos los servicios",
  "emails.empty": "No hay servicios de correo en tu alcance todavía.",
  "emails.col": "Servicio",
  "emails.start": "Crea un servicio de correo de ejemplo para explorar los buzones (sin Nodo real todavía).",
  "emails.startBtn": "Crear servicio de ejemplo",
  "domains.desc": "Portafolio de dominios y registro.",
  "domains.all": "Portafolio de dominios",
  "domains.empty": "Tu portafolio está vacío. Registra un dominio abajo.",
  "domains.col": "Dominio",
  "domains.register": "Registrar un dominio",
  "domains.registerBtn": "Registrar",
  "vps.desc": "Instancias de servidor virtual que puedes administrar.",
  "vps.all": "Tus instancias",
  "vps.empty": "No tienes instancias VPS. Crea una de ejemplo abajo.",
  "vps.col": "Instancia",
  "vps.start": "Crea una instancia VPS de ejemplo para explorar la gestión (simulada, sin hypervisor real).",
  "vps.startBtn": "Crear VPS de ejemplo",
} as const;

type Key = keyof typeof ES;

const EN: Record<Key, string> = {
  "lang.label": "Language",
  "nav.home": "Home",
  "nav.sites": "Websites",
  "nav.emails": "Emails",
  "nav.domains": "Domains",
  "nav.vps": "VPS",
  "action.logout": "Sign out",
  "footer.tagline": "Your hosting platform",
  "login.title": "Sign in",
  "login.email": "Email",
  "login.password": "Password",
  "login.signin": "Sign in",
  "login.signup": "Create account",
  "login.firstOwner": "The first signup becomes the Owner.",
  "login.demo": "Demo data:",
  "login.seed": "seed",
  "login.error": "Error",
  "login.netError": "Network error",
  "home.heading.owner": "Administration — global view",
  "home.heading.reseller": "Reseller panel",
  "home.heading.customer": "My panel",
  "home.note.owner": "You see all resellers and their customers (direct and indirect).",
  "home.note.reseller": "You see your own tenant and your customers.",
  "home.note.customer": "You see your services.",
  "home.quick": "Quick actions",
  "home.q.sites": "Manage websites",
  "home.q.emails": "Manage email",
  "home.scope": "Tenants in your scope",
  "home.subs": "Customers / subscriptions",
  "col.status": "Status",
  "sites.desc": "Hosting accounts you can manage. Open one to manage its websites.",
  "sites.all": "All accounts",
  "sites.empty": "No hosting accounts in your scope yet.",
  "sites.col": "Account",
  "start.title": "Start here",
  "sites.start": "Create a sample hosting account to explore the panel (no real Node yet).",
  "sites.startBtn": "Create sample account",
  "emails.desc": "Email services you can manage. Open one to manage its mailboxes.",
  "emails.all": "All services",
  "emails.empty": "No email services in your scope yet.",
  "emails.col": "Service",
  "emails.start": "Create a sample email service to explore mailboxes (no real Node yet).",
  "emails.startBtn": "Create sample service",
  "domains.desc": "Domain portfolio and registration.",
  "domains.all": "Domain portfolio",
  "domains.empty": "Your portfolio is empty. Register a domain below.",
  "domains.col": "Domain",
  "domains.register": "Register a domain",
  "domains.registerBtn": "Register",
  "vps.desc": "Virtual server instances you can manage.",
  "vps.all": "Your instances",
  "vps.empty": "You have no VPS instances. Create a sample one below.",
  "vps.col": "Instance",
  "vps.start": "Create a sample VPS instance to explore management (simulated, no real hypervisor).",
  "vps.startBtn": "Create sample VPS",
};

const DICT: Record<Locale, Record<Key, string>> = { es: ES, en: EN };

export function t(locale: Locale, key: Key): string {
  return DICT[locale]?.[key] ?? ES[key] ?? key;
}

/** Resuelve el locale: query `?lang=` → cookie `lang` → brand → "es". */
export function resolveLocale(input: { query?: string | null; cookie?: string | null; brand?: string | null }): Locale {
  const v = input.query || input.cookie || input.brand || "es";
  return v === "en" ? "en" : "es";
}
