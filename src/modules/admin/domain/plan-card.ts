/**
 * Regras puras da mensalidade no cartão, no painel (21/12/2026, cartão 0f9b8f97).
 * Sem React e sem rede: tudo aqui é testável isolado.
 *
 * O admin gera um link do Asaas e manda para a loja. A loja cadastra o cartão
 * lá e a mensalidade passa a ser cobrada sozinha, todo mês. Na dúvida, o cartão
 * é desligado e a loja volta ao Pix. Contrato: seções 4.2, 4.5 e 4.12 de
 * docs_roadmap/2026-12-21-lote-dia/06-cartao-asaas-desenho.md.
 */
import { formatCents } from "@/lib/money";
import type { ApiError } from "../infrastructure/api-error";
import type {
  ActivePlanPrice,
  AdminPlanCardView,
  PlanCardFee,
  PlanCardStatus,
  PlanCode,
  StorePlanPrice,
} from "../infrastructure/subscriptions-api";
import { planName } from "./plan-display";

const has = (map: object, key: string) => Object.prototype.hasOwnProperty.call(map, key);

// ─── Situação ───────────────────────────────────────────────────────────────

export interface PlanCardStatusView {
  label: string;
  variant: "warning" | "success" | "muted" | "outline" | "destructive";
}

const STATUS_VIEW: Record<PlanCardStatus, PlanCardStatusView> = {
  PENDING_SETUP: { label: "Esperando o cadastro", variant: "warning" },
  ACTIVE: { label: "Ligado", variant: "success" },
  // O Asaas ainda não confirmou que parou de cobrar: não é "Desligado".
  STOPPING: { label: "Desligando", variant: "warning" },
  STOPPED: { label: "Desligado", variant: "outline" },
  EXPIRED: { label: "Link vencido", variant: "muted" },
};

/** Texto e cor da situação. Situação que a tela não conhece sai como veio. */
export function planCardStatus(status: string): PlanCardStatusView {
  return has(STATUS_VIEW, status)
    ? STATUS_VIEW[status as PlanCardStatus]
    : { label: status, variant: "outline" };
}

/**
 * Cartão que trocar de plano, dar cortesia ou estender o ciclo desligaria: o
 * ligado e o link esperando o cadastro. Devolve a situação, ou `null`.
 */
export function liveCardStatus(
  card: Pick<AdminPlanCardView, "status"> | null | undefined,
): "ACTIVE" | "PENDING_SETUP" | null {
  if (card?.status === "ACTIVE" || card?.status === "PENDING_SETUP") return card.status;
  return null;
}

/** O aviso antes de trocar de plano, dar cortesia ou estender o ciclo (seção 4.12). */
export function cardStopWarning(status: "ACTIVE" | "PENDING_SETUP"): string {
  return status === "ACTIVE"
    ? "Esta loja paga no cartão. Ao confirmar, o cartão é desligado e a loja volta ao Pix. Ela pode ligar de novo depois."
    : "Esta loja tem um link do cartão esperando o cadastro. Ao confirmar, o link deixa de valer e a loja continua no Pix. Dá para gerar outro depois.";
}

/** Complemento do aviso de sucesso quando a API diz que desligou o cartão. */
export function withCardStoppedNote(message: string, cardStopped: boolean): string {
  return cardStopped ? `${message} O cartão foi desligado e a loja volta ao Pix.` : message;
}

/** "Visa final 1234", "final 1234", "Visa" ou `null` (o Asaas ainda não mandou). */
export function cardLabel(
  brand: string | null | undefined,
  last4: string | null | undefined,
): string | null {
  const name = brand?.trim()
    ? brand.trim().charAt(0).toUpperCase() + brand.trim().slice(1).toLowerCase()
    : null;
  const end = last4?.trim() ? `final ${last4.trim()}` : null;
  if (name && end) return `${name} ${end}`;
  return name ?? end;
}

// ─── Por que desligou ───────────────────────────────────────────────────────

const STOP_REASON: Record<string, string> = {
  PLAN_CHANGED: "o plano foi trocado",
  ON_INVOICE: "a mensalidade passou a ir na fatura",
  DOWNGRADE_SCHEDULED: "a loja pediu para descer de plano",
  PLAN_CANCELLED: "a loja cancelou o plano",
  COURTESY: "a loja ganhou cortesia",
  PERIOD_EXTENDED: "o ciclo foi estendido",
  NOT_RENEWED: "o plano não foi renovado",
  ACCOUNT_DELETED: "a conta foi apagada",
  CARD_REFUSED: "o cartão foi recusado",
  CHARGEBACK: "contestação no banco",
  UNAPPLIED_PAYMENT: "um pagamento não pôde valer",
  STORE_REQUEST: "a loja pediu",
  ADMIN_REQUEST: "um admin pediu",
  REPLACED: "outro cartão foi ligado",
  ASAAS_SIDE: "a assinatura foi apagada no Asaas",
};

/** Motivo do desligamento em português. Motivo que a tela não conhece sai como veio. */
export function planCardStopReason(reason: string | null | undefined): string | null {
  if (!reason) return null;
  return has(STOP_REASON, reason) ? STOP_REASON[reason] : reason;
}

// ─── Quem fez ───────────────────────────────────────────────────────────────

/** "Asaas", "sistema" ou o e-mail de quem fez. `null` = ninguém registrado. */
export function planCardActor(actor: string | null | undefined): string | null {
  if (!actor) return null;
  if (actor === "system:asaas") return "Asaas";
  if (actor.startsWith("system:")) return "sistema";
  return actor;
}

/** "pelo Asaas", "pelo sistema" ou "por fulano@…". `null` = ninguém registrado. */
export function planCardByActor(actor: string | null | undefined): string | null {
  const who = planCardActor(actor);
  if (!who) return null;
  return who === "Asaas" || who === "sistema" ? `pelo ${who}` : `por ${who}`;
}

// ─── Eventos ────────────────────────────────────────────────────────────────

/**
 * Os `kind` que a API grava em `shared.subscription_card_events` (lidos em 21/12/2026
 * de `subscription-card.service.ts` e `subscription-card-payment.service.ts`). O banco
 * não tem CHECK nessa coluna e o vocabulário cresce: por isso o texto de reserva.
 */
const EVENT_KIND: Record<string, string> = {
  // Link
  CHECKOUT_OPENED: "Link gerado",
  CHECKOUT_FAILED: "O Asaas não abriu o link",
  CHECKOUT_DISCARDED: "Link descartado",
  CHECKOUT_CLOSED: "Link encerrado no Asaas",
  LINK_EXPIRED: "Link vencido ou cancelado",
  // Cartão e pagamentos
  LINKED: "Cartão ligado",
  PAYMENT_INFO: "Aviso de cobrança do Asaas",
  PAYMENT_PAID: "Mensalidade paga",
  PAYMENT_HELD: "Pagamento guardado, sem mudar o plano",
  PAYMENT_ALREADY_APPLIED: "Pagamento que já valia",
  PAYMENT_REFUSED: "Cartão recusado",
  PAYMENT_DELETED: "Cobrança apagada no Asaas",
  ORPHAN_PAYMENT: "Pagamento sem loja",
  CARD_REFUSED: "Recusa final do cartão",
  CHARGEBACK: "Contestação no banco",
  REFUND: "Estorno",
  // Desligar
  STOP_REQUESTED: "Pedido para desligar",
  STOP_PENDING: "Esperando o Asaas confirmar que parou",
  STOP_CONFIRMED: "Desligamento confirmado pelo Asaas",
  STOP_ALERT: "Alerta à equipe: o Asaas não confirmou que parou",
  STOPPED_BY_ASAAS: "Cartão desligado pelo Asaas",
  SUBSCRIPTION_ENDED: "Assinatura encerrada no Asaas",
  // Volta ao Pix
  PIX_FALLBACK: "Mensalidade passou para o Pix",
  PIX_REPRICED: "Pix saiu com o preço de hoje",
  PIX_FALLBACK_SKIPPED: "Mensalidade cancelada, sem Pix",
  PIX_FALLBACK_FAILED: "O Pix da mensalidade não foi gerado",
  // Resto dos avisos
  ASAAS_EVENT: "Aviso do Asaas",
  // Nomes do desenho que a API não grava hoje.
  LINK_CREATED: "Link gerado",
  STOPPED: "Cartão desligado",
  REFUNDED: "Estorno",
};

/** Nome do evento. Tipo que a tela não conhece: texto de reserva, com o código para a equipe. */
export function planCardEventLabel(kind: string): string {
  return has(EVENT_KIND, kind) ? EVENT_KIND[kind] : `Outro evento do cartão (${kind})`;
}

// ─── Plano do link ──────────────────────────────────────────────────────────

export interface CardLinkOption {
  value: PlanCode;
  label: string;
  /** O que a API cobra desta empresa: o preço combinado, senão o da tabela. */
  priceInCents: number;
  /** `TURN_ON` = cartão no plano atual (cobra no fim do ciclo); `UPGRADE` = cobra na hora. */
  kind: "TURN_ON" | "UPGRADE";
}

/** A taxa do cartão em centavos: a mesma conta da API (percentual arredondado + fixo). */
export function planCardFeeInCents(priceInCents: number, fee: PlanCardFee | null | undefined): number {
  if (!fee || priceInCents <= 0) return 0;
  return Math.round((priceInCents * fee.percent) / 100) + fee.fixedCents;
}

/** O que o cartão cobra por mês: preço do plano + taxa do cartão. */
export function planCardAmountInCents(
  priceInCents: number,
  fee: PlanCardFee | null | undefined,
): number {
  return priceInCents + planCardFeeInCents(priceInCents, fee);
}

/**
 * Planos para o link do cartão (seção 4.5.1): o plano atual, se é pago e ativo,
 * para LIGAR o cartão; e os mais caros, para SUBIR pagando no cartão. Plano de
 * preço zero nunca entra. O plano em que o cartão já está ligado sai (a API
 * responderia "já ligado").
 *
 * Quais planos entram e a ordem seguem a tabela; o VALOR é o preço combinado da
 * loja (`storePrices`), que é o que a API grava no link (08-preco-combinado.md, 9.1).
 *
 * Sem a lista de preços (carregando ou erro): nenhum. Sem preço, sem botão.
 */
export function cardLinkOptions(
  plans: readonly ActivePlanPrice[] | null | undefined,
  current: { code: PlanCode; monthlyPriceInCents: number },
  cardOnPlan: string | null,
  storePrices?: readonly Pick<StorePlanPrice, "planCode" | "chargedPriceInCents">[] | null,
  fee?: PlanCardFee | null,
): CardLinkOption[] {
  // O que o cartão cobra: o preço da loja mais a taxa do cartão, que é da empresa.
  const charged = (plan: ActivePlanPrice) =>
    planCardAmountInCents(
      storePrices?.find((price) => price.planCode === plan.code)?.chargedPriceInCents ??
        plan.monthlyPriceInCents,
      fee,
    );
  const paid = (plans ?? []).filter((plan) => plan.monthlyPriceInCents > 0);
  const turnOn = paid.find((plan) => plan.code === current.code && plan.code !== cardOnPlan);
  const upgrades = paid
    .filter((plan) => plan.monthlyPriceInCents > current.monthlyPriceInCents)
    .sort((a, b) => a.monthlyPriceInCents - b.monthlyPriceInCents);
  const options: CardLinkOption[] = [];
  if (turnOn) {
    options.push({
      value: turnOn.code,
      label: `Plano atual: ${planName(turnOn.code)} · ${formatCents(charged(turnOn))}/mês`,
      priceInCents: charged(turnOn),
      kind: "TURN_ON",
    });
  }
  for (const plan of upgrades) {
    options.push({
      value: plan.code,
      label: `Subir para ${planName(plan.code)} · ${formatCents(charged(plan))}/mês`,
      priceInCents: charged(plan),
      kind: "UPGRADE",
    });
  }
  return options;
}

/** "21/01/2027" a partir de `AAAA-MM-DD`, sem conta de fuso. Fora do formato: `null`. */
export function plainDateBr(day: string | null | undefined): string | null {
  const match = day ? /^(\d{4})-(\d{2})-(\d{2})/.exec(day) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : null;
}

// ─── Erros ──────────────────────────────────────────────────────────────────

const ERROR_TEXT: Record<string, string> = {
  NOT_AVAILABLE_FOR_TABLE: "Esta opção não vale para empresa da tabela nova.",
  PLAN_NOT_IN_TABLE: "Este plano não existe na tabela desta empresa.",
  CARD_UNAVAILABLE: "O pagamento no cartão não está ligado agora.",
  PLAN_NOT_PAYABLE: "Este plano não aceita cartão. Escolha um plano ativo e pago.",
  NOT_AN_UPGRADE: "Escolha o plano atual ou um plano mais caro.",
  UNDER_COURTESY: "Esta empresa está em cortesia. Encerre a cortesia antes de gerar o link.",
  CARD_ALREADY_ON: "O cartão já está ligado neste plano.",
  CARD_NOT_ON: "Esta empresa já não tem cartão ligado.",
};

/**
 * Texto do erro para o admin. Os códigos da rota ganham texto próprio; o
 * `CARD_NOT_ELIGIBLE` tem um texto por motivo (`PAID_AHEAD`, fatura, saída do plano…),
 * já escrito para a equipe, e sai como a API mandou, como o 404 da
 * própria rota ("Loja não encontrada.") sai como a API escreveu; o resto (Asaas
 * fora, rota que a API ainda não tem) sai com o texto simples de quem chamou.
 */
export function planCardErrorMessage(
  error: Pick<ApiError, "status" | "code" | "message">,
  fallback: string,
): string {
  if (error.code && has(ERROR_TEXT, error.code)) return ERROR_TEXT[error.code];
  if (error.code === "CARD_NOT_ELIGIBLE" && error.message) return error.message;
  if (error.status === 404 && error.message && !error.message.startsWith("Cannot ")) {
    return error.message;
  }
  return fallback;
}
