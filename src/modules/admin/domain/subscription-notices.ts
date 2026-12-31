/**
 * Avisos da tela de Assinaturas ligados ao preço combinado e ao Pix da renovação
 * (21/12/2026). Regras puras: sem React e sem rede.
 *
 * Contrato: docs_roadmap/2026-12-21-lote-dia/08-preco-combinado.md, 8.1.1, 8.1.4,
 * 8.1.5 e 8.1.7, e as regras R11, R13, R14 e R16 da seção 2.
 *
 * O que cada aviso afirma foi conferido no código da API (ramo
 * feat/preco-combinado-por-loja), não só no contrato:
 * - Estender, trocar direto e cortesia cancelam o Pix da renovação em aberto que
 *   deixou de valer (`cancelStaleRenewalCharges`, chamado pelos três).
 * - A rodada do D-3 só gera o Pix de loja em plano pago, sem cortesia e sem saída
 *   ou descida marcada (`isEligibleForRenewalCharge`, `openDueRenewals`).
 * - A virada (`rollOnce`) derruba para o Grátis o plano pago sem renovação
 *   pendente, sem olhar cortesia. A cortesia grava o fim do ciclo = fim da cortesia.
 */
import { formatCents } from "@/lib/money";
import type {
  AdminRenewalCharge,
  PlanCode,
  StorePlanPrice,
} from "../infrastructure/subscriptions-api";
import { planChargePlanLabel } from "./plan-charge";
import type { PlanDisplay } from "./plan-display";
import { brtDayLabel, coversFromDayLabel, hasStorePrice } from "./plan-price";

const DAY_MS = 24 * 60 * 60 * 1000;

const timeOf = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? null : ms;
};

/** "21/12" em Brasília. */
const brtDayMonth = (iso: string | null | undefined) => brtDayLabel(iso).slice(0, 5);

/** "2027-01-16" (dia de Brasília), para comparar dias sem fuso. */
const brtDayKey = (date: Date): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

/** O dia de Brasília `days` dias antes do dia de `iso`: { key: "2027-01-16", label: "16/01/2027" }. */
function brtDayBefore(iso: string, days: number): { key: string; label: string } | null {
  const ms = timeOf(iso);
  if (ms === null) return null;
  const [y, m, d] = brtDayKey(new Date(ms)).split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d - days));
  const two = (n: number) => String(n).padStart(2, "0");
  const yy = day.getUTCFullYear();
  const mm = two(day.getUTCMonth() + 1);
  const dd = two(day.getUTCDate());
  return { key: `${yy}-${mm}-${dd}`, label: `${dd}/${mm}/${yy}` };
}

// ─── 8.1.1: o preço na célula "Plano" da Situação atual ─────────────────────

/**
 * Segunda linha da célula "Plano": "R$ 299,00/mês" ou "R$ 199,00/mês (catálogo R$ 299,00)".
 *
 * - Empresa da tabela nova (`display`): a frase de preço da API, sem conta.
 * - Grátis (ou plano sem preço): nada.
 * - Preços da loja ainda não chegaram (`undefined`: carregando ou erro): nada. Não
 *   mostra o da tabela no lugar do combinado.
 * - API sem a rota (`null`): o preço da tabela, que é o que ela cobra.
 * - Plano fora da lista da loja (inativo sem preço combinado): o da tabela.
 */
export function currentPlanPriceLine(input: {
  planCode: PlanCode;
  /** `detail.plan.monthlyPriceInCents`: o preço do plano na tabela. */
  catalogPriceInCents: number;
  storePrices: readonly StorePlanPrice[] | null | undefined;
  display?: Pick<PlanDisplay, "name" | "priceLabel"> | null;
}): string | null {
  const { planCode, catalogPriceInCents, storePrices } = input;
  if (input.display?.priceLabel) return input.display.priceLabel;
  if (planCode === "FREE" || storePrices === undefined) return null;
  const price = storePrices?.find((item) => item.planCode === planCode) ?? null;
  if (price && hasStorePrice(price)) {
    return price.chargedPriceInCents === price.catalogPriceInCents
      ? `${formatCents(price.chargedPriceInCents)}/mês`
      : `${formatCents(price.chargedPriceInCents)}/mês (catálogo ${formatCents(price.catalogPriceInCents)})`;
  }
  const charged = price ? price.chargedPriceInCents : catalogPriceInCents;
  return charged > 0 ? `${formatCents(charged)}/mês` : null;
}

// ─── Pago adiantado (R11, R13, R16) ─────────────────────────────────────────

/**
 * Sinal "pago adiantado", o mesmo da API (`isPaidAhead`): o ciclo de agora ainda
 * não começou, ou há mensalidade PAGA cobrindo um ciclo que começa depois de agora e
 * que já entrou no fim do ciclo (paga sem efeito, com a loja em outro plano, não conta).
 * Devolve o fim do ciclo pago (até quando a empresa tem o plano), ou `null`.
 */
export function paidAheadUntil(input: {
  currentPeriodStart: string | null | undefined;
  currentPeriodEnd: string | null | undefined;
  /** `recent` do Pix da renovação (as últimas mensalidades da loja). */
  renewals?: readonly Pick<AdminRenewalCharge, "status" | "coversPeriodStart" | "coversPeriodEnd">[] | null;
  now?: Date;
}): string | null {
  const now = (input.now ?? new Date()).getTime();
  const end = timeOf(input.currentPeriodEnd);
  if (end === null || end <= now) return null;
  const start = timeOf(input.currentPeriodStart);
  const paidLater = (input.renewals ?? []).some((charge) => {
    const covers = timeOf(charge.coversPeriodStart);
    const coversEnd = timeOf(charge.coversPeriodEnd);
    return (
      charge.status === "PAID" &&
      covers !== null &&
      covers > now &&
      coversEnd !== null &&
      coversEnd <= end
    );
  });
  return (start !== null && start > now) || paidLater ? (input.currentPeriodEnd as string) : null;
}

/** "Cobrar por Pix" (R16). */
export function paidAheadUpgradePixText(until: string): string {
  const day = brtDayLabel(until);
  return `Esta empresa já pagou o próximo ciclo (até ${day}). Se ela subir de plano por Pix agora, o plano novo vale no dia do pagamento e o fim do ciclo continua em ${day}.`;
}

/** "Trocar de plano", a troca direta (R13). Vale para qualquer plano, o Grátis também. */
export function paidAheadDirectChangeText(until: string): string {
  const day = brtDayLabel(until);
  return `Esta empresa já pagou o próximo ciclo (até ${day}). A troca vale na hora e o fim do ciclo continua em ${day}.`;
}

/**
 * "Liberar cortesia" (R11): a cortesia começa no fim do ciclo pago. A API só usa o
 * fim pago quando ele passa da cortesia que já corre; senão, nada muda e não há aviso.
 */
export function paidAheadCourtesyText(input: {
  until: string;
  courtesyUntil: string | null | undefined;
  now?: Date;
}): string | null {
  const until = timeOf(input.until);
  if (until === null) return null;
  const courtesy = timeOf(input.courtesyUntil);
  const base = Math.max(courtesy ?? 0, (input.now ?? new Date()).getTime());
  if (until <= base) return null;
  return `Esta empresa já pagou o próximo ciclo (até ${brtDayLabel(input.until)}). A cortesia começa depois dele, em ${coversFromDayLabel(input.until)}.`;
}

/** Aviso de sucesso da cortesia com `courtesyStartsAt` (8.1.5). Sem o campo, nada. */
export function courtesyStartsText(courtesyStartsAt: string | null | undefined): string | null {
  if (timeOf(courtesyStartsAt) === null) return null;
  return `A cortesia começa depois do mês já pago, em ${coversFromDayLabel(courtesyStartsAt)}.`;
}

// ─── 8.1.7: estender, trocar direto e cortesia com Pix da renovação em aberto ─

export type RenewalCancelForm = "EXTEND" | "CHANGE_PLAN" | "COURTESY";

const ACTION_CANCELS: Record<RenewalCancelForm, string> = {
  EXTEND: "Estender o ciclo cancela esse Pix.",
  CHANGE_PLAN: "Trocar o plano aqui cancela esse Pix.",
  COURTESY: "Dar a cortesia cancela esse Pix.",
};

/**
 * A rodada automática (D-3) gera o Pix desta loja quando o ciclo chegar perto do fim:
 * plano pago, sem cortesia, sem saída nem descida marcada.
 */
export function renewalAutoEligible(input: {
  planCode: PlanCode;
  courtesyUntil: string | null | undefined;
  scheduledPlanCode?: PlanCode | null;
  cancelAtPeriodEnd?: boolean;
  now?: Date;
}): boolean {
  if (input.planCode === "FREE" || input.scheduledPlanCode || input.cancelAtPeriodEnd) return false;
  const courtesy = timeOf(input.courtesyUntil);
  return !(courtesy !== null && courtesy > (input.now ?? new Date()).getTime());
}

/**
 * O fim do ciclo depois de estender, como a API faz: parte do fim de agora (ou de
 * agora, se o ciclo já acabou) e soma os dias. Dias fora de 1..365: `null`.
 */
export function extendedPeriodEnd(
  currentPeriodEnd: string | null | undefined,
  days: number,
  now: Date = new Date(),
): string | null {
  if (!Number.isInteger(days) || days < 1 || days > 365) return null;
  const end = timeOf(currentPeriodEnd);
  const base = end !== null && end > now.getTime() ? end : now.getTime();
  return new Date(base + days * DAY_MS).toISOString();
}

/**
 * Aviso antes de salvar, quando há Pix da renovação em aberto (`live` do
 * `GET …/renewal-charge`). Sem `live` (ou API sem a rota): nada, igual a hoje.
 *
 * "Há um Pix da renovação em aberto (R$ 199,00, gerado em 21/12). Estender o ciclo
 * cancela esse Pix. Se a empresa já tem o código, avise que ele não vale mais. …"
 */
export function renewalPixCancelWarning(input: {
  live: Pick<AdminRenewalCharge, "amountInCents" | "createdAt"> | null | undefined;
  form: RenewalCancelForm;
  /** Estender: o fim do ciclo depois de estender (`extendedPeriodEnd`). */
  extendedEnd?: string | null;
  /** Estender: a rodada automática gera outro (`renewalAutoEligible`). */
  autoRenewal?: boolean;
}): string | null {
  const { live, form } = input;
  if (!live) return null;
  const parts = [
    `Há um Pix da renovação em aberto (${formatCents(live.amountInCents)}, gerado em ${brtDayMonth(live.createdAt)}).`,
    ACTION_CANCELS[form],
    "Se a empresa já tem o código, avise que ele não vale mais.",
  ];
  if (form === "EXTEND" && input.autoRenewal) {
    parts.push(
      input.extendedEnd
        ? `A rodada automática gera outro 3 dias antes do novo fim do ciclo (${brtDayMonth(input.extendedEnd)}).`
        : "A rodada automática gera outro 3 dias antes do novo fim do ciclo.",
    );
  }
  if (form === "CHANGE_PLAN") {
    // As pílulas trocam no clique: não dá para saber antes qual plano vem.
    parts.push(
      "Num plano pago, a mensalidade do plano novo sai 3 dias antes do fim do ciclo novo. No Grátis não há mensalidade.",
    );
  }
  if (form === "COURTESY") parts.push("Durante a cortesia não há cobrança.");
  return parts.join(" ");
}

/** Depois de salvar: " Pix da renovação cancelado: avise a empresa." quando a API cancelou algum. */
export function renewalCancelledSuffix(count: number | null | undefined): string {
  if (!count || count <= 0) return "";
  return count === 1
    ? " Pix da renovação cancelado: avise a empresa."
    : ` ${count} Pix da renovação cancelados: avise a empresa.`;
}

// ─── Loja em cortesia: o que acontece quando ela acaba ──────────────────────

/**
 * Loja em cortesia num plano pago, com o ciclo terminando junto com a cortesia
 * (o que a cortesia grava): durante ela, a rodada do D-3 pula a loja e o Pix do
 * painel é recusado (`UNDER_COURTESY`). Na virada seguinte ao fim, sem Pix da
 * renovação pendente, a loja cai para o Grátis.
 *
 * Fora disso (sem cortesia, Grátis, saída ou descida marcada, ciclo estendido
 * além da cortesia): `null`, porque a frase não seria verdade.
 *
 * `adminPix: false` (API sem a rota da renovação, 404): a queda para o Grátis
 * vale do mesmo jeito (é a rodada e a virada de hoje), mas o botão "Gerar Pix…"
 * não existe, então o texto não fala dele.
 */
export function courtesyEndNotice(input: {
  planCode: PlanCode;
  currentPeriodEnd: string | null | undefined;
  courtesyUntil: string | null | undefined;
  scheduledPlanCode?: PlanCode | null;
  cancelAtPeriodEnd?: boolean;
  adminPix?: boolean;
  now?: Date;
}): { text: string; short: string } | null {
  const now = input.now ?? new Date();
  const courtesy = timeOf(input.courtesyUntil);
  const end = timeOf(input.currentPeriodEnd);
  if (courtesy === null || courtesy <= now.getTime() || end === null || end > courtesy) return null;
  if (input.planCode === "FREE" || input.scheduledPlanCode || input.cancelAtPeriodEnd) return null;

  const endDay = brtDayLabel(input.currentPeriodEnd);
  const plan = planChargePlanLabel(input.planCode);
  // A rodada roda todo dia às 9h e pega o ciclo que acaba nos próximos 3 dias.
  const d3 = brtDayBefore(input.currentPeriodEnd as string, 3);
  const withRound = d3 !== null && brtDayKey(now) < d3.key;
  const adminPix = input.adminPix ?? true;
  const round = `Para ela continuar no ${plan} pagando, encerre a cortesia antes de ${d3?.label}: a rodada automática gera o Pix sozinha 3 dias antes do fim do ciclo.`;
  const sentences = [
    `Quando a cortesia acabar, em ${endDay}, a empresa volta ao Grátis se ninguém gerar o Pix da renovação.`,
    adminPix
      ? "Durante a cortesia, a rodada automática não gera esse Pix e o painel não deixa gerar."
      : "Durante a cortesia, a rodada automática não gera esse Pix.",
  ];
  if (withRound) sentences.push(round);
  if (adminPix) {
    sentences.push(
      withRound
        ? "Ou encerre e use “Gerar Pix para renovar o plano atual”."
        : `Para ela continuar no ${plan} pagando, encerre a cortesia e use “Gerar Pix para renovar o plano atual”.`,
    );
  }
  return {
    text: sentences.join(" "),
    short: `Quando a cortesia acabar, em ${endDay}, a empresa volta ao Grátis se ninguém gerar este Pix. Encerre a cortesia para poder gerar.`,
  };
}
