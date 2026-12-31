import type { PlanDisplay } from "../domain/plan-display";
import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

const plansFinanceApi = createAuthedClient("/v1/admin/finance/plans");

export interface PlansFinanceUpcoming {
  subscriptionId: string;
  storeId: string;
  storeName: string;
  planCode: string;
  /** Planos novos: nome e textos da oferta. Ausentes = o rótulo de hoje. */
  planName?: string;
  display?: PlanDisplay;
  /** O valor que a loja paga (preço combinado, senão o do plano). API anterior a 21/12: o do plano. */
  monthlyPriceInCents: number;
  /** O preço do plano na tabela (sem o combinado). Ausente = API anterior a 21/12/2026. */
  catalogMonthlyPriceInCents?: number;
  status: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  daysLeft: number;
  expired: boolean;
  expiringSoon: boolean;
  cancelAtPeriodEnd: boolean;
  scheduledPlanCode: string | null;
  courtesyUntil: string | null;
  lastPaidAt: string | null;
}

export interface PlansFinanceOverview {
  period: { from: string | null; to: string | null };
  received: {
    amountInCents: number;
    count: number;
    byPlan: {
      planCode: string;
      planName?: string;
      display?: PlanDisplay;
      kind: string;
      count: number;
      amountInCents: number;
    }[];
  };
  /** Pix pago em cobrança cancelada/vencida: dinheiro entrou, plano NÃO ativado (API nova; ausente em API antiga). */
  paidNotActivated?: {
    count: number;
    amountInCents: number;
    items: {
      chargeId: string;
      storeId: string;
      storeName: string | null;
      planCode: string;
      planName?: string;
      display?: PlanDisplay;
      status: string;
      amountInCents: number;
      correlationId: string;
      paidAt: string | null;
    }[];
  };
  contracted: {
    /** Soma do valor cobrado de cada loja (com os preços combinados). */
    amountInCents: number;
    /** A mesma soma pela tabela de planos. Ausente = API anterior a 21/12/2026. */
    catalogAmountInCents?: number;
    stores: number;
  };
  expiringSoonCount: number;
  expiredCount: number;
  storesByPlan: {
    planCode: string;
    planName: string;
    display?: PlanDisplay;
    monthlyPriceInCents: number;
    stores: number;
    active: number;
    pastDue: number;
    suspended: number;
    cancelled: number;
  }[];
  upcoming: PlansFinanceUpcoming[];
  truncated: boolean;
  formulas: {
    received: string;
    paidNotActivated?: string;
    contracted: string;
    storesByPlan: string;
    upcoming: string;
  };
}

export async function getPlansFinance(params: {
  from?: string;
  to?: string;
}): Promise<PlansFinanceOverview> {
  const res = await plansFinanceApi.get("", {
    params: {
      ...(params.from ? { from: `${params.from}T00:00:00.000-03:00` } : {}),
      ...(params.to ? { to: `${params.to}T23:59:59.999-03:00` } : {}),
    },
  });
  return res.data.data;
}
