/**
 * Resolución del actor de la petición. Hoy es un stub por cabeceras (dev); en
 * Fase 2 real lo provee la sesión de better-auth (Membership → tenant + rol).
 */

export interface Actor {
  userId: string;
  tenantId: string;
  role: string;
}

export function actorFromHeaders(headers: Headers): Actor | null {
  const tenantId = headers.get("x-actor-tenant");
  if (!tenantId) return null;
  return {
    userId: headers.get("x-actor-user") ?? "dev",
    tenantId,
    role: headers.get("x-actor-role") ?? "customer",
  };
}
