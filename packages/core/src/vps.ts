/**
 * Módulo VPS (panel de cliente, docs ref Hostinger módulo 5). Un Recurso de Tipo
 * `vps` = una instancia (máquina). A diferencia de web/email/domain, no es una
 * lista de items sino UNA instancia con estado de energía + acciones. El
 * aprovisionamiento real necesita un ComputeProvider (hypervisor/cloud); v1 simula.
 */
import type { AgentContext } from "./drivers";

export interface VpsInstance {
  hostname: string;
  ip: string;
  region: string;
  os: string;
  vcpu: number;
  ramMb: number;
  diskGb: number;
  power: string; // "running" | "stopped"
}

export type VpsAction = "start" | "stop" | "reboot";

export interface VpsBackup {
  id: string;
  createdAt: string;
  note: string;
}

export interface FirewallRule {
  id: string;
  port: string;
  action: string; // allow | deny
  source: string; // CIDR o "any"
}

export interface NewFirewallRule {
  port: string;
  action: string;
  source?: string;
}

export interface SshKey {
  id: string;
  name: string;
  publicKey: string;
}

export interface NewSshKey {
  name: string;
  publicKey: string;
}

/** Capacidad: gestión de la instancia (detalle, energía, OS, backups, firewall). */
export interface VpsOps {
  get(ctx: AgentContext, accountRef: string): Promise<VpsInstance>;
  setPower(ctx: AgentContext, accountRef: string, action: VpsAction): Promise<VpsInstance>;
  reinstall(ctx: AgentContext, accountRef: string, os: string): Promise<VpsInstance>;
  listBackups(ctx: AgentContext, accountRef: string): Promise<VpsBackup[]>;
  createBackup(ctx: AgentContext, accountRef: string, note: string): Promise<VpsBackup>;
  listFirewall(ctx: AgentContext, accountRef: string): Promise<FirewallRule[]>;
  addFirewallRule(ctx: AgentContext, accountRef: string, input: NewFirewallRule): Promise<FirewallRule>;
  deleteFirewallRule(ctx: AgentContext, accountRef: string, id: string): Promise<void>;
  // Acceso SSH por clave (ultra liviano: solo metadatos; el agente las instala en
  // authorized_keys del Nodo). El terminal lo pone tu propio cliente SSH.
  listSshKeys(ctx: AgentContext, accountRef: string): Promise<SshKey[]>;
  addSshKey(ctx: AgentContext, accountRef: string, input: NewSshKey): Promise<SshKey>;
  deleteSshKey(ctx: AgentContext, accountRef: string, id: string): Promise<void>;
}

export interface VpsManager {
  readonly id: string; // "db:vps"
  readonly serviceType: string; // "vps"
  vps?: VpsOps;
}

/** Plantillas de OS/stack del autoinstalador de VPS (estático). */
export const VPS_TEMPLATES: { key: string; name: string }[] = [
  { key: "ubuntu-22.04", name: "Ubuntu 22.04" },
  { key: "debian-12", name: "Debian 12" },
  { key: "almalinux-9", name: "AlmaLinux 9" },
  { key: "docker", name: "Docker (Ubuntu)" },
  { key: "wordpress", name: "WordPress (Ubuntu)" },
  { key: "cyberpanel", name: "CyberPanel" },
];

export interface VpsSubmodule {
  key: string;
  label: string;
  ready: boolean;
}

export const VPS_SUBMODULES: VpsSubmodule[] = [
  { key: "overview", label: "Resumen", ready: true },
  { key: "os", label: "OS y plantillas", ready: true },
  { key: "access", label: "Acceso", ready: true },
  { key: "backups", label: "Backups", ready: true },
  { key: "firewall", label: "Firewall", ready: true },
];

/** Instancia por defecto (determinista a partir del ref) para una VPS aún sin
 *  estado persistido. La IP/hostname son simulados (sin hypervisor real). */
export function defaultVpsInstance(ref: string): VpsInstance {
  const octet = (ref.charCodeAt(0) % 250) + 2;
  return {
    hostname: `srv-${ref.slice(-8)}`,
    ip: `203.0.113.${octet}`,
    region: "sa-east-1",
    os: "ubuntu-22.04",
    vcpu: 2,
    ramMb: 4096,
    diskGb: 80,
    power: "running",
  };
}
