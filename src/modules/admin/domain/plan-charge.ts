/**
 * Regras puras do Pix na troca de plano (20/12/2026, cartão 0f9b8f97).
 * Sem React e sem rede: tudo aqui é testável isolado.
 *
 * O admin escolhe o plano, gera o Pix e o plano SÓ muda quando o pagamento cai.
 * O Pix é só para subir de plano (pela tabela de planos). O VALOR cobrado é o
 * preço combinado da loja, senão o da tabela: a tela troca o valor das opções
 * com `withStorePrices` (plan-price.ts, 21/12/2026).
 */
import { formatCents } from "@/lib/money";
import type { ApiError } from "../infrastructure/api-error";
import type {
  ActivePlanPrice,
  AdminPlanCharge,
  PlanChargeDisplayStatus,
  PlanCode,
} from "../infrastructure/subscriptions-api";
import { cardLabel } from "./plan-card";
import { planName } from "./plan-display";

const has = (map: object, key: string) => Object.prototype.hasOwnProperty.call(map, key);

// ─── Pix ou cartão ──────────────────────────────────────────────────────────

/** A cobrança é (ou foi) paga no cartão. Sem o campo (API anterior): Pix. */
export function isCardCharge(charge: Pick<AdminPlanCharge, "method">): boolean {
  return charge.method === "CARD";
}

/**
 * Rótulo da cobrança no cartão: "Cartão Visa final 1234", ou só "Cartão" antes
 * de o Asaas mandar a bandeira. `null` = cobrança por Pix.
 */
export function planChargeCardLabel(
  charge: Pick<AdminPlanCharge, "method" | "cardBrand" | "cardLast4">,
): string | null {
  if (!isCardCharge(charge)) return null;
  const card = cardLabel(charge.cardBrand, charge.cardLast4);
  return card ? `Cartão ${card}` : "Cartão";
}

// ─── Planos que aceitam Pix ─────────────────────────────────────────────────

export interface PixPlanOption {
  value: PlanCode;
  /** "Vip · R$ 69,90/mês". */
  label: string;
  /** Mensalidade cheia do plano na tabela de planos. */
  priceInCents: number;
}

/**
 * Planos que o admin pode cobrar por Pix: ativos, pagos e MAIS CAROS que o plano
 * atual (a API compara por preço, como no site). Do mais barato para o mais caro.
 *
 * Sem a lista de preços (carregando ou erro): nenhum. Sem preço, sem botão.
 */
export function pixPlanOptions(
  plans: readonly ActivePlanPrice[] | null | undefined,
  currentPriceInCents: number,
): PixPlanOption[] {
  return (plans ?? [])
    .filter(
      (plan) => plan.monthlyPriceInCents > 0 && plan.monthlyPriceInCents > currentPriceInCents,
    )
    .sort((a, b) => a.monthlyPriceInCents - b.monthlyPriceInCents)
    .map((plan) => ({
      value: plan.code,
      label: `${planName(plan.code)} · ${formatCents(plan.monthlyPriceInCents)}/mês`,
      priceInCents: plan.monthlyPriceInCents,
    }));
}

/** Nome do plano da cobrança pelo rótulo do painel; código desconhecido sai como veio. */
export function planChargePlanLabel(planCode: string): string {
  return planName(planCode);
}

// ─── Situação ───────────────────────────────────────────────────────────────

export interface PlanChargeStatusView {
  label: string;
  variant: "warning" | "success" | "muted" | "outline" | "destructive";
}

const STATUS_VIEW: Record<PlanChargeDisplayStatus, PlanChargeStatusView> = {
  AWAITING_PAYMENT: { label: "Pendente", variant: "warning" },
  PAID: { label: "Pago", variant: "success" },
  EXPIRED: { label: "Vencido", variant: "muted" },
  CANCELLED: { label: "Cancelado", variant: "outline" },
  // O dinheiro entrou e o plano NÃO mudou: nunca vira "Pago" nem "Cancelado".
  PAID_NOT_APPLIED: { label: "Pago sem trocar o plano", variant: "destructive" },
};

/** Texto e cor da situação. Situação que a tela não conhece sai como veio, sem derrubar nada. */
export function planChargeStatus(displayStatus: string): PlanChargeStatusView {
  return has(STATUS_VIEW, displayStatus)
    ? STATUS_VIEW[displayStatus as PlanChargeDisplayStatus]
    : { label: displayStatus, variant: "outline" };
}

/**
 * A cobrança que esta tela viu pendente e que agora está PAGA.
 *
 * Só "paga" comemora. A cobrança também some de `live` quando é cancelada, vence
 * ou é substituída por outra: ler o sumiço como pagamento faria a tela dizer que
 * o plano mudou sem ninguém ter pago.
 */
export function findNewlyPaidCharge(
  recent: readonly AdminPlanCharge[],
  watchedIds: ReadonlySet<string>,
): AdminPlanCharge | null {
  return (
    recent.find((charge) => charge.displayStatus === "PAID" && watchedIds.has(charge.id)) ?? null
  );
}

// ─── Quem gerou e quem cancelou ─────────────────────────────────────────────

/** "gerado por fulano@…" ou, sem admin, a própria empresa (site ou app). */
export function planChargeOrigin(charge: Pick<AdminPlanCharge, "createdByAdminEmail">): string {
  return charge.createdByAdminEmail
    ? `gerado por ${charge.createdByAdminEmail}`
    : "aberto pela empresa (site ou app)";
}

/** Marcas que a API grava no lugar do e-mail quando não foi um admin que cancelou. */
const CANCELLED_BY_SYSTEM: Record<string, string> = {
  "system:direct-assign": "porque o plano foi trocado direto",
  "system:courtesy": "porque a empresa ganhou cortesia",
  "system:replaced": "porque outro Pix foi gerado",
  "system:provider-failed": "porque o Pix não chegou a ser gerado",
  // Pix de troca gerado no painel foi pago: o que sobrou em aberto na loja morre junto.
  "system:upgrade-paid": "porque outro Pix de troca de plano foi pago",
  // Pix da renovação de um ciclo ou plano que mudou: estender, trocar direto, cortesia (R14, 21/12/2026).
  "system:cycle-moved": "porque o ciclo ou o plano da empresa mudou",
};

/**
 * Quem cancelou, para a linha do histórico: "por fulano@…" ou o motivo do sistema.
 * `null` = cancelada pelo caminho do site (a empresa escolheu outro plano) ou
 * marca que a tela não conhece: a linha fica só com a data.
 */
export function planChargeCancelledBy(marker: string | null | undefined): string | null {
  if (!marker) return null;
  if (marker.startsWith("system:")) {
    return has(CANCELLED_BY_SYSTEM, marker) ? CANCELLED_BY_SYSTEM[marker] : null;
  }
  return `por ${marker}`;
}

// ─── Erros ──────────────────────────────────────────────────────────────────

const ERROR_TEXT: Record<string, string> = {
  NOT_AVAILABLE_FOR_TABLE: "Esta opção não vale para empresa da tabela nova.",
  PLAN_NOT_IN_TABLE: "Este plano não existe na tabela desta empresa.",
  PLAN_NOT_PAYABLE: "Este plano não aceita Pix. Escolha um plano ativo e pago.",
  NOT_AN_UPGRADE:
    "O Pix é só para subir de plano. Para manter ou descer, troque o plano direto.",
  UNDER_COURTESY: "Esta empresa está em cortesia. Encerre a cortesia antes de gerar o Pix.",
  CHECKOUT_UNAVAILABLE: "O pagamento por Pix está fora do ar agora. Tente de novo em instantes.",
  CHARGE_REPLACED:
    "Este Pix foi cancelado enquanto era gerado. Confira o Pix em aberto da empresa e gere de novo se precisar.",
  CHARGE_NOT_PENDING: "Este Pix já foi pago. O plano foi trocado e não dá mais para cancelar.",
};

/**
 * Texto do erro para o admin.
 *
 * - Os códigos que a rota documenta ganham texto próprio.
 * - 404 da própria rota ("Loja não encontrada.", "Nenhuma assinatura encontrada
 *   para esta loja.", "Cobrança não encontrada.") sai como a API escreveu: é um
 *   caso que não se resolve tentando de novo.
 * - O resto (falha da Woovi com mensagem técnica, rota que a API ainda não tem e
 *   responde "Cannot POST …") sai com o texto simples de quem chamou.
 */
export function planChargeErrorMessage(
  error: Pick<ApiError, "status" | "code" | "message">,
  fallback: string,
): string {
  if (error.code && has(ERROR_TEXT, error.code)) return ERROR_TEXT[error.code];
  if (error.status === 404 && error.message && !error.message.startsWith("Cannot ")) {
    return error.message;
  }
  return fallback;
}

// ─── Endereços que vêm de fora ──────────────────────────────────────────────

/** Só endereço `https` vira imagem ou link na tela (o valor vem da Woovi, pela API). */
export function httpsUrlOrNull(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
