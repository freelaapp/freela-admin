import type {
  MonthlyGoalApproveOutcome,
  MonthlyGoalRequestItem,
  MonthlyGoalStatus,
} from "../infrastructure/monthly-goal-api";
import { apiErrorOf } from "../infrastructure/api-error";

/** Tela "Bônus do mês": textos e decisões puras (testadas sem React). */

export const REFUSE_REASON_MIN = 5;
export const REFUSE_REASON_MAX = 500;

export const MONTHLY_GOAL_STATUS_LABEL: Record<MonthlyGoalStatus, string> = {
  PENDING: "Aguardando aprovação",
  APPROVED: "Em pagamento",
  PAID: "Pago",
  FAILED: "Falhou",
  REFUSED: "Recusado",
};

export const MONTHLY_GOAL_STATUS_TONE: Record<MonthlyGoalStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  APPROVED: "bg-sky-50 text-sky-800 border-sky-200",
  PAID: "bg-emerald-50 text-emerald-800 border-emerald-200",
  FAILED: "bg-red-50 text-red-800 border-red-200",
  REFUSED: "bg-neutral-100 text-neutral-700 border-neutral-200",
};

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export function formatBrl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** `2026-12` → "dezembro de 2026". Valor fora do formato volta como veio. */
export function formatCompetenceMonth(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  const index = match ? Number(match[2]) - 1 : -1;
  if (!match || index < 0 || index > 11) return month;
  return `${MONTHS[index]} de ${match[1]}`;
}

/** Mês corrente em Brasília (UTC−3 fixo, sem horário de verão desde 2019), `AAAA-MM`. */
export function currentCompetenceMonth(now: Date): string {
  const brasilia = new Date(now.getTime() - 3 * 3_600_000);
  return `${brasilia.getUTCFullYear()}-${String(brasilia.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Os `count` meses até o corrente, do mais novo para o mais antigo (opções do filtro). */
export function recentCompetenceMonths(now: Date, count = 6): string[] {
  const [year, month] = currentCompetenceMonth(now).split("-").map(Number);
  return Array.from({ length: count }, (_, back) => {
    const total = year * 12 + (month - 1) - back;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
  });
}

/** O que o bloco representa: bloco 2 de 10 = "20 serviços bem avaliados (bloco 2)". */
export function blockRangeLabel(item: Pick<MonthlyGoalRequestItem, "blockNumber" | "blockSize">): string {
  const end = item.blockNumber * item.blockSize;
  return `${end} serviços bem avaliados (bloco ${item.blockNumber})`;
}

export interface ActionAvailability {
  allowed: boolean;
  /** Por que não dá, em linguagem de gente (só quando `allowed` é falso). */
  reason: string | null;
}

const DECIDABLE: readonly MonthlyGoalStatus[] = ["PENDING", "FAILED"];

/** Aprovar paga na hora; só com a chave ligada, na fila e com o bloco ainda garantido. */
export function approveAvailability(item: MonthlyGoalRequestItem, enabled: boolean): ActionAvailability {
  if (!enabled) return { allowed: false, reason: "A Meta do mês está desligada na API." };
  if (!DECIDABLE.includes(item.status)) {
    return { allowed: false, reason: `Pedido ${MONTHLY_GOAL_STATUS_LABEL[item.status].toLowerCase()}.` };
  }
  if (!item.current.stillEarned) {
    return { allowed: false, reason: notEarnedText(item) };
  }
  return { allowed: true, reason: null };
}

/** Recusar não move dinheiro: vale com a chave desligada, mas só na fila. */
export function refuseAvailability(item: MonthlyGoalRequestItem): ActionAvailability {
  if (!DECIDABLE.includes(item.status)) {
    return { allowed: false, reason: `Pedido ${MONTHLY_GOAL_STATUS_LABEL[item.status].toLowerCase()}.` };
  }
  return { allowed: true, reason: null };
}

/** "Hoje contam 17 de 20 (faltam 3). O pedido espera; não recuse por isso." */
export function notEarnedText(
  item: Pick<MonthlyGoalRequestItem, "blockNumber" | "blockSize" | "current">,
): string {
  const needed = item.blockNumber * item.blockSize;
  const missing = Math.max(0, needed - item.current.countedServices);
  return (
    `Não está mais garantido: hoje contam ${item.current.countedServices} de ${needed} serviços ` +
    `(faltam ${missing}; nota trocada, vaga cancelada ou estorno). O pedido pode esperar; não recuse por isso.`
  );
}

export interface ConcentrationSignal {
  /** `alta` = a maior empresa tem 70 % ou mais dos serviços contados. */
  level: "alta" | "normal" | "sem-dados";
  text: string;
}

export const CONCENTRATION_ALERT_RATIO = 0.7;

/** Sinal de combinação entre empresa e freelancer, sempre com a conta. */
export function concentrationSignal(item: Pick<MonthlyGoalRequestItem, "current">): ConcentrationSignal {
  const { countedServices, distinctCompanies, topCompanyServices } = item.current;
  if (countedServices <= 0) return { level: "sem-dados", text: "Nenhum serviço contando hoje." };
  const pct = Math.round((topCompanyServices / countedServices) * 100);
  const companies = distinctCompanies === 1 ? "1 empresa" : `${distinctCompanies} empresas`;
  const text = `${topCompanyServices} de ${countedServices} serviços na mesma empresa (${pct} %), ${companies} no mês.`;
  return {
    level: topCompanyServices / countedServices >= CONCENTRATION_ALERT_RATIO ? "alta" : "normal",
    text,
  };
}

/** Linha de detalhe da situação (quem, quando, por quê). */
export function statusDetail(item: MonthlyGoalRequestItem, formatInstant: (iso: string) => string): string | null {
  const who = (ref: MonthlyGoalRequestItem["approvedBy"]) => ref?.name ?? "admin";
  switch (item.status) {
    case "APPROVED":
      if (item.creditUnknownAt) {
        return (
          `A Woovi não confirmou o crédito (${formatInstant(item.creditUnknownAt)}). ` +
          "Confira na Woovi antes de qualquer coisa: o sistema não tenta de novo para não pagar em dobro."
        );
      }
      return item.approvedAt ? `Aprovado por ${who(item.approvedBy)} em ${formatInstant(item.approvedAt)}.` : null;
    case "PAID":
      return item.paidAt
        ? `Pago em ${formatInstant(item.paidAt)}${item.approvedBy ? `, aprovado por ${who(item.approvedBy)}` : ""}.`
        : "Pago.";
    case "FAILED":
      return `Falhou${item.failureReason ? `: ${item.failureReason}` : ""}. Aprovar de novo tenta outra vez.`;
    case "REFUSED":
      return (
        `Recusado por ${who(item.refusedBy)}${item.refusedAt ? ` em ${formatInstant(item.refusedAt)}` : ""}` +
        `${item.refuseReason ? `: ${item.refuseReason}` : ""}.`
      );
    default:
      return null;
  }
}

/** O aviso depois de aprovar (a API devolve o desfecho do pagamento). */
export function approveOutcomeMessage(outcome: MonthlyGoalApproveOutcome, amountInCents: number): {
  tone: "success" | "error" | "warning";
  text: string;
} {
  if (outcome === "PAID") return { tone: "success", text: `Bônus de ${formatBrl(amountInCents)} pago.` };
  if (outcome === "FAILED") {
    return { tone: "error", text: "A Woovi recusou o crédito. O pedido ficou como Falhou; dá para aprovar de novo." };
  }
  return {
    tone: "warning",
    text: "A Woovi não confirmou o crédito. Confira na Woovi antes de qualquer coisa; o sistema não repete sozinho.",
  };
}

/** Motivo da recusa: 5 a 500 letras sem contar espaços nas pontas. */
export function refuseReasonError(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length < REFUSE_REASON_MIN) return `Escreva o motivo (pelo menos ${REFUSE_REASON_MIN} letras).`;
  if (trimmed.length > REFUSE_REASON_MAX) return `Motivo longo demais (até ${REFUSE_REASON_MAX} letras).`;
  return null;
}

/** Mensagem de erro das rotas da fila, pelo `code` da API. */
export function monthlyGoalErrorMessage(err: unknown): string {
  const error = apiErrorOf(err);
  switch (error.code) {
    case "MONTHLY_GOAL_BLOCK_NOT_EARNED": {
      const counted = Number(error.extra.countedServices);
      const needed = Number(error.extra.neededServices);
      const numbers =
        Number.isFinite(counted) && Number.isFinite(needed) ? ` Hoje contam ${counted} de ${needed} serviços.` : "";
      return `O bloco não está mais garantido.${numbers} O pedido continua na fila.`;
    }
    case "MONTHLY_GOAL_DISABLED":
      return "A Meta do mês está desligada na API.";
    case "MONTHLY_GOAL_NO_PIX_KEY":
      return "O freelancer não tem chave Pix cadastrada. O pedido continua na fila.";
    case "MONTHLY_GOAL_NO_PROVIDER_ACCOUNT":
      return "O freelancer não tem conta de pagamento. O pedido continua na fila.";
    case "MONTHLY_GOAL_REQUEST_STATUS":
      return "Este pedido já mudou de situação. A lista foi atualizada.";
    case "MONTHLY_GOAL_REQUEST_NOT_FOUND":
      return "Pedido não encontrado.";
    default:
      if (error.status === 403) return "Sem permissão para a fila de bônus (área Indicações).";
      if (error.status === 404) return "A API ainda não tem a Meta do mês.";
      return error.message ?? "Não deu para concluir. Tente de novo.";
  }
}
