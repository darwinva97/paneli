/**
 * Composición del ManagementDriver de `web`: agrupa las capacidades por concern
 * (sites, databases, … se suman por slice). Dos variantes: contra el agente del
 * Nodo (real) y demo in-memory (panel clickeable sin Nodo). docs/08, D-012.
 */
import type { ManagementDriver, Website } from "@paneli/core";
import type { FetchFn } from "../agent/client";
import { agentWebSiteOps } from "./web-sites";
import { demoSiteOps } from "./web-sites-demo";
import { agentWebDatabaseOps } from "./web-databases";
import { demoDatabaseOps } from "./web-databases-demo";
import { agentWebFileOps } from "./web-files";
import { demoFileOps } from "./web-files-demo";
import { agentWebDnsOps } from "./web-dns";
import { demoDnsOps } from "./web-dns-demo";
import { agentWebSslOps } from "./web-ssl";
import { demoSslOps } from "./web-ssl-demo";
import { agentWebAppOps } from "./web-apps";
import { demoAppOps } from "./web-apps-demo";

export function agentWebManagement(fetchFn?: FetchFn): ManagementDriver {
  return {
    id: "agent:web",
    serviceType: "web",
    sites: agentWebSiteOps(fetchFn),
    apps: agentWebAppOps(fetchFn),
    databases: agentWebDatabaseOps(fetchFn),
    files: agentWebFileOps(fetchFn),
    dns: agentWebDnsOps(fetchFn),
    ssl: agentWebSslOps(fetchFn),
  };
}

export function demoWebManagement(siteSeed?: Record<string, Website[]>): ManagementDriver {
  return {
    id: "demo:web",
    serviceType: "web",
    sites: demoSiteOps(siteSeed),
    apps: demoAppOps(),
    databases: demoDatabaseOps(),
    files: demoFileOps(),
    dns: demoDnsOps(),
    ssl: demoSslOps(),
  };
}
