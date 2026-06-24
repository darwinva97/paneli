// @paneli/drivers — adaptadores concretos (gateways, providers, apps, service
// drivers). Implementan las interfaces de @paneli/core. Añadir un proveedor =
// un adaptador nuevo aquí, sin tocar el core.
export * from "./gateways/manual";
export * from "./gateways/mercadopago";
export * from "./agent/client";
export * from "./services/web";
export * from "./services/web-sites";
export * from "./services/web-sites-demo";
export * from "./services/web-databases";
export * from "./services/web-databases-demo";
export * from "./services/web-files";
export * from "./services/web-files-demo";
export * from "./services/web-dns";
export * from "./services/web-dns-demo";
export * from "./services/web-ssl";
export * from "./services/web-ssl-demo";
export * from "./services/web-apps";
export * from "./services/web-apps-demo";
export * from "./services/web-management";
export * from "./services/email-management";
