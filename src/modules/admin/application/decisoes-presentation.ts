import type {
  ContestationFilter,
  ContestationItem,
  ContestationStatus,
} from "../infrastructure/vacancy-contestations-api";
import type {
  InactiveAccountItem,
  InactiveAccountsFilter,
  InactiveAccountsMode,
} from "../infrastructure/inactive-accounts-api";
import { apiErrorOf } from "../infrastructure/api-error";

/** Textos e formatos das telas de contestações (D1) e contas paradas (D3), sem palavras de vínculo. */

const BR = { timeZone: "America/Sao_Paulo" } as const;

/** "26/11/2026 18:00", em horário de Brasília. Vazio quando a data não existe. */
export function dateTimeBr(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", {
    ...BR,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "26/11/2026". */
export function dateBr(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pt-BR", { ...BR, day: "2-digit", month: "2-digit", year: "numeric" });
}

/** A chave da API está desligada (404 `FEATURE_DISABLED`). */
export function isFeatureDisabled(error: unknown): boolean {
  const e = apiErrorOf(error);
  return e.status === 404 && e.code === "FEATURE_DISABLED";
}

// ---------------------------------------------------------------- D1: contestações

export const CONTESTATION_DISABLED_TEXT =
  "A contestação da empresa ainda não está ligada.";

export const CONTESTATION_TABS: ReadonlyArray<[ContestationFilter, string]> = [
  ["open", "Abertas"],
  ["closed", "Resolvidas"],
  ["all", "Todas"],
];

export const CONTESTATION_EMPTY: Record<ContestationFilter, string> = {
  open: "Nenhuma contestação aberta.",
  closed: "Nenhuma contestação resolvida.",
  all: "Nenhuma contestação ainda.",
};

const STATUS_LABEL: Record<ContestationStatus, string> = {
  OPEN: "Aberta",
  IN_PROGRESS: "Em análise",
  CLOSED: "Resolvida",
};

export function contestationStatusLabel(status: string): string {
  return STATUS_LABEL[status as ContestationStatus] ?? status;
}

/** "Garçom, Casa do Zé" (ou só o que existir). */
export function contestationTitle(item: ContestationItem): string {
  const v = item.vacancy;
  const parts = [v?.title, v?.companyName].filter((p): p is string => !!p);
  return parts.length ? parts.join(", ") : "Serviço sem dados da vaga";
}

/** O prazo, dito com a conta: "48 horas depois do fim do serviço". */
export function contestationWindowText(item: ContestationItem): string {
  return `Contestou em ${dateTimeBr(item.createdAt)}, dentro do prazo de ${item.windowHours} horas depois do fim do serviço (${dateTimeBr(item.serviceEndedAt)}).`;
}

export const CONTESTATION_PAYMENT_NOTE =
  "Contestar não muda o pagamento do freelancer. Aqui você confere o que aconteceu e fecha com uma nota.";

export const CLOSE_NOTE_MIN = 5;

// ---------------------------------------------------------------- D3: contas paradas

export const INACTIVE_TABS: ReadonlyArray<[InactiveAccountsFilter, string]> = [
  ["open", "Na lista"],
  ["blocked", "Barradas"],
  ["anonymized", "Anonimizadas"],
  ["all", "Todas"],
];

export const INACTIVE_EMPTY: Record<InactiveAccountsFilter, string> = {
  open: "Nenhuma conta na lista.",
  blocked: "Nenhuma conta barrada.",
  anonymized: "Nenhuma conta anonimizada.",
  all: "Nenhuma conta parada.",
};

export const INACTIVE_LIST_LIMIT = 500;

export function inactiveModeText(mode: InactiveAccountsMode): string {
  if (mode === "OFF")
    return "A rotina das contas paradas está desligada: nada é lido nem gravado.";
  if (mode === "REPORT")
    return "Modo relatório: a rotina só faz esta lista. Nenhuma conta é alterada e ninguém é avisado.";
  return "Modo aplicar: a rotina avisa por e-mail e, passado o prazo do aviso, anonimiza o perfil. Registros de contratação, contrato, pagamento e fiscal ficam guardados.";
}

const INACTIVE_STATUS_LABEL: Record<string, string> = {
  REPORTED: "Seria anonimizada",
  NOTIFIED: "Avisada por e-mail",
  ANONYMIZING: "Anonimizando",
  BLOCKED: "Barrada",
  ANONYMIZED: "Anonimizada",
};

export function inactiveStatusLabel(status: string): string {
  return INACTIVE_STATUS_LABEL[status] ?? status;
}

/** Meses completos entre o último sinal e hoje (nunca negativo). */
export function idleMonths(lastActivityAt: string, now: Date = new Date()): number {
  const last = new Date(lastActivityAt);
  if (Number.isNaN(last.getTime())) return 0;
  let months =
    (now.getUTCFullYear() - last.getUTCFullYear()) * 12 + (now.getUTCMonth() - last.getUTCMonth());
  if (now.getUTCDate() < last.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

/**
 * Por que a conta está na lista (ou por que está barrada), com a conta dos meses. Os meses são os
 * REAIS (do último sinal até hoje); `inactiveMonths` da API é o parâmetro da regra (12), não o tempo
 * parado (revisão, achado 6).
 */
export function inactiveWhyText(item: InactiveAccountItem, now: Date = new Date()): string {
  const base = `Sem nenhum uso há ${idleMonths(item.lastActivityAt, now)} meses (último sinal em ${dateBr(item.lastActivityAt)}). A regra anonimiza a partir de ${item.inactiveMonths} meses.`;
  if (item.status === "BLOCKED") {
    return `${base} Não entra na anonimização agora: ${(item.blockedLabel ?? "tem pendência").toLowerCase()}.`;
  }
  if (item.status === "NOTIFIED" && item.anonymizeAfter) {
    return `${base} Avisada em ${dateBr(item.notifiedAt)}; o perfil seria anonimizado a partir de ${dateBr(item.anonymizeAfter)}.`;
  }
  if (item.status === "ANONYMIZED") {
    return `${base} Perfil anonimizado em ${dateBr(item.anonymizedAt)}.`;
  }
  return base;
}

/** O total real da aba (a lista mostra no máximo 500). `null` quando a API não mandou os totais. */
export function inactiveTotalFor(
  filter: InactiveAccountsFilter,
  totals: Record<string, number> | undefined,
): number | null {
  if (!totals) return null;
  const sum = (...k: string[]) => k.reduce((a, s) => a + (totals[s] ?? 0), 0);
  if (filter === "open") return sum("REPORTED", "NOTIFIED", "ANONYMIZING");
  if (filter === "blocked") return sum("BLOCKED");
  if (filter === "anonymized") return sum("ANONYMIZED");
  return sum("REPORTED", "NOTIFIED", "ANONYMIZING", "BLOCKED", "ANONYMIZED", "CLEARED");
}

export const INACTIVE_APPLY_REFUSED_TEXT =
  "O modo aplicar está recusado: falta ligar a guarda dos registros (HIRING_RECORDS_ENABLED). Enquanto isso a rotina só faz esta lista e ninguém é avisado nem anonimizado.";

export function inactiveCountText(shown: number, filterLabel: string): string {
  return `${shown} ${shown === 1 ? "conta" : "contas"} em "${filterLabel}".`;
}
