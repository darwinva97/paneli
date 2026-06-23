/**
 * Cálculo de facturación (puro, docs/03). El motor de billing construye la factura
 * a partir del plan + complementos, prorratea cambios, y define el calendario de
 * dunning. Importes en número (la persistencia los guarda como numeric).
 */

export interface InvoiceLine {
  description: string;
  amount: number;
}

export interface InvoiceDraft {
  currency: string;
  lines: InvoiceLine[];
  total: number;
}

export interface PlanPricing {
  name: string;
  price: number;
  currency: string;
}

export interface AddonPricing {
  name: string;
  price: number;
  qty: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildInvoice(plan: PlanPricing, addons: AddonPricing[] = []): InvoiceDraft {
  const lines: InvoiceLine[] = [{ description: plan.name, amount: round2(plan.price) }];
  for (const a of addons) {
    lines.push({ description: a.qty > 1 ? `${a.name} ×${a.qty}` : a.name, amount: round2(a.price * a.qty) });
  }
  const total = round2(lines.reduce((s, l) => s + l.amount, 0));
  return { currency: plan.currency, lines, total };
}

/** Importe prorrateado por la fracción de periodo restante (upgrades/downgrades). */
export function prorate(amount: number, periodDays: number, remainingDays: number): number {
  if (periodDays <= 0) return 0;
  const fraction = Math.max(0, Math.min(1, remainingDays / periodDays));
  return round2(amount * fraction);
}

/** Días tras el impago para reintentar el cobro; tras el último → suspender. */
export const DUNNING_DAYS: readonly number[] = [1, 3, 7];
