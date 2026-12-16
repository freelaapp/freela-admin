import { formatInstantDateTime } from "@/lib/date.utils";
import {
  PARAMETER_REASON_MAX,
  PARAMETER_REASON_MIN,
  type PlatformParameter,
  type PlatformParameterChange,
} from "../infrastructure/platform-parameters-api";

/** Textos do cartão "Parâmetros das regras" (ux.md §1). Puro, sem React. */

/** A API marca os parâmetros de ligar/desligar com esta unidade; a tela mostra Sim / Não e manda 0 ou 1. */
export const FLAG_UNIT = "0 ou 1";

export function isFlagParameter(param: Pick<PlatformParameter, "unit">): boolean {
  return param.unit === FLAG_UNIT;
}

/** "50%" (a unidade colada), "2 turnos" (separada) ou "Sim" / "Não" (parâmetro de 0 ou 1). */
export function formatParameterValue(value: number, unit: string): string {
  if (unit === FLAG_UNIT) return value === 1 ? "Sim" : "Não";
  if (!unit) return String(value);
  return unit === "%" ? `${value}%` : `${value} ${unit}`;
}

/**
 * Dias sem taxa para empresa nova (API `fee_waiver.new_store_days`, 02/12/2026): o cadastro de
 * empresa ganha esse número de dias sem taxa. 0 = desligado.
 */
export const NEW_STORE_FEE_WAIVER_KEY = "fee_waiver.new_store_days";

/** Parâmetros em que 0 quer dizer "desligado" (a tela escreve "Desligado" em vez de "0 dias"). */
const ZERO_MEANS_OFF = new Set<string>([NEW_STORE_FEE_WAIVER_KEY]);

export function zeroMeansOff(key: string): boolean {
  return ZERO_MEANS_OFF.has(key);
}

/** Singular das unidades por extenso ("1 dia", não "1 dias"). */
const SINGULAR_UNIT: Record<string, string> = { dias: "dia", turnos: "turno", meses: "mês", anos: "ano", semanas: "semana" };

/** O número com a unidade, com o singular ("1 dia", "7 dias", "50%"). É o valor grande do cartão. */
export function parameterAmount(param: Pick<PlatformParameter, "unit">, value: number): string {
  if (value === 1 && SINGULAR_UNIT[param.unit]) return `1 ${SINGULAR_UNIT[param.unit]}`;
  return formatParameterValue(value, param.unit);
}

/**
 * O valor em frases ("Hoje:", "Padrão:", histórico, aviso): "Desligado" quando 0 desliga o
 * parâmetro; no resto, o número com a unidade.
 */
export function parameterValueLabel(param: Pick<PlatformParameter, "key" | "unit">, value: number): string {
  if (value === 0 && zeroMeansOff(param.key)) return "Desligado";
  return parameterAmount(param, value);
}

/** O parâmetro está fazendo efeito agora: chave da regra ligada e, se 0 desliga, valor acima de 0. */
export function parameterIsOn(param: Pick<PlatformParameter, "key" | "value" | "inEffect">): boolean {
  return param.inEffect && !(param.value === 0 && zeroMeansOff(param.key));
}

/** Só a chave V3 liga a regra; com ela desligada o valor fica guardado. 0 que desliga: "Desligado". */
export function stateLabel(
  param: Pick<PlatformParameter, "inEffect"> & Partial<Pick<PlatformParameter, "key" | "value">>,
): string {
  if (param.key && param.value === 0 && zeroMeansOff(param.key)) return "Desligado";
  return param.inEffect ? "Em vigor" : "Guardado; regra desligada";
}

export type ParameterSubjectId =
  | "selecao"
  | "suplente"
  | "cancelamento"
  | "faltas"
  | "rodizio"
  | "taxa"
  | "privacidade"
  | "relatorio"
  | "outras";

/** Os grupos da aba Regras, por assunto (e não pela chave técnica), na ordem da tela. */
export const PARAMETER_SUBJECTS: ReadonlyArray<{ id: ParameterSubjectId; title: string }> = [
  { id: "selecao", title: "Seleção e pré-seleção" },
  { id: "suplente", title: "Suplente: prazo da empresa para aprovar" },
  { id: "cancelamento", title: "Cancelamento e desistência" },
  { id: "faltas", title: "Faltas, chegada e contestação" },
  { id: "rodizio", title: "Rodízio: limite de turnos com a mesma empresa" },
  { id: "taxa", title: "Taxa e bônus" },
  { id: "privacidade", title: "Privacidade e registros" },
  { id: "relatorio", title: "Relatório do cliente" },
  { id: "outras", title: "Outras regras" },
];

/** O assunto de um parâmetro. Chave nova que ninguém classificou cai em "Outras regras". */
export function parameterSubjectOf(key: string): ParameterSubjectId {
  if (key === "ranking.worked_here_cap_pct" || key.startsWith("vip.")) return "selecao";
  if (key.startsWith("reserve_approval.")) return "suplente";
  if (key === "penalty.min_notice_hours" || key.startsWith("cancellation.")) return "cancelamento";
  if (
    key.startsWith("penalty.") ||
    key.startsWith("arrival.") ||
    key.startsWith("attendance.") ||
    key.startsWith("contest.")
  ) {
    return "faltas";
  }
  if (key.startsWith("rotation.")) return "rodizio";
  if (key.startsWith("fee_waiver.") || key.startsWith("monthly_goal.")) return "taxa";
  if (key.startsWith("privacy.") || key.startsWith("records.")) return "privacidade";
  if (key.startsWith("client_report.")) return "relatorio";
  return "outras";
}

export function parameterSubjectTitle(id: ParameterSubjectId): string {
  return PARAMETER_SUBJECTS.find((s) => s.id === id)?.title ?? "Outras regras";
}

/** "Faixa: 0 a 100" ou, para Sim / Não, "Escolha: Sim ou Não". */
export function rangeSummary(param: Pick<PlatformParameter, "unit" | "min" | "max">): string {
  return isFlagParameter(param) ? "Escolha: Sim ou Não" : `Faixa: ${param.min} a ${param.max}`;
}

/** Linha da faixa: "Entre 0 e 31." e, quando 0 desliga, "0 = desligado". */
export function rangeHint(param: Pick<PlatformParameter, "key" | "min" | "max"> & { unit?: string }): string {
  if (param.unit === FLAG_UNIT) return "Escolha Sim ou Não.";
  const base = `Entre ${param.min} e ${param.max}.`;
  return param.min === 0 && zeroMeansOff(param.key) ? `${base} 0 = desligado.` : base;
}

/** A partir de quando a troca vale (o rodapé do diálogo). `today` = o valor de hoje já formatado. */
export function changeScopeNote(key: string, today: string): string {
  if (key.startsWith("rotation.")) return "Vale para as próximas escolhas. Turnos já confirmados não mudam.";
  if (key.startsWith("client_report.")) {
    return "Vale para os próximos relatórios gerados. Não muda nenhuma regra de contratação.";
  }
  if (key.startsWith("monthly_goal.")) {
    return `Vale a partir do próximo mês. O mês em andamento continua com ${today} (a regra de cada mês fica gravada).`;
  }
  if (key === NEW_STORE_FEE_WAIVER_KEY) {
    return (
      "Vale para as empresas que se cadastrarem daqui em diante (leva até 1 minuto). Quem já se cadastrou " +
      "não muda: para dar a semana a uma loja que já existe, use Redes > Dar semana sem taxa."
    );
  }
  return `Vale para as próximas vagas abertas. As vagas já abertas continuam com ${today}.`;
}

/** O aviso depois de salvar. */
export function savedMessage(param: Pick<PlatformParameter, "key" | "label" | "unit">, next: number): string {
  if (param.key === NEW_STORE_FEE_WAIVER_KEY) {
    return next === 0
      ? `${param.label}: desligado. As próximas empresas que se cadastrarem pagam a taxa normal.`
      : `${param.label} salvo: ${parameterValueLabel(param, next)}. Vale para as próximas empresas que se cadastrarem.`;
  }
  if (param.key.startsWith("client_report.")) {
    return `${param.label} salvo: ${parameterValueLabel(param, next)}. Vale para os próximos relatórios.`;
  }
  const target = param.key.startsWith("rotation.") ? "escolhas" : "vagas";
  return `${param.label} salvo: ${formatParameterValue(next, param.unit)}. Vale para as próximas ${target}.`;
}

/** O texto do botão de salvar com um valor válido digitado. */
export function saveButtonLabel(param: Pick<PlatformParameter, "key" | "unit">, next: number): string {
  if (next === 0 && zeroMeansOff(param.key)) return "Salvar e desligar";
  return `Salvar ${parameterValueLabel(param, next)}`;
}

/**
 * Com o tamanho real da rodada (pré-selecionados): "5 da lista de 10" (a API arredonda para baixo:
 * `floor(tamanho x %)`). Sem ele a tela não inventa lista: só "teto 50%".
 */
export function capSeatsLabel(capPct: number, roundSize?: number | null): string {
  if (!roundSize || roundSize <= 0) return `teto ${capPct}%`;
  return `${Math.floor((roundSize * capPct) / 100)} da lista de ${roundSize}`;
}

/** `version > 0` = alguém já alterou (mesmo que o valor tenha voltado ao padrão). */
export function lastChangeLabel(param: PlatformParameter): string {
  if (param.version <= 0 || !param.updatedAt) return "Valor inicial (ninguém alterou)";
  return `Alterado por ${param.updatedBy ?? "um admin"} em ${formatInstantDateTime(param.updatedAt)}`;
}

export interface ParameterInputErrors {
  value: string | null;
  reason: string | null;
}

/** Valida o que foi digitado no diálogo (a API valida de novo: 422). */
export function validateParameterInput(
  param: Pick<PlatformParameter, "min" | "max" | "value">,
  rawValue: string,
  rawReason: string,
): ParameterInputErrors {
  const text = rawValue.trim();
  const number = text === "" ? Number.NaN : Number(text);
  let value: string | null = null;
  if (!Number.isInteger(number) || number < param.min || number > param.max) {
    value = `Use um número entre ${param.min} e ${param.max}.`;
  } else if (number === param.value) {
    value = "É o valor de hoje.";
  }
  const reasonLength = rawReason.trim().length;
  let reason: string | null = null;
  if (reasonLength < PARAMETER_REASON_MIN) {
    reason = `Conte o motivo em pelo menos ${PARAMETER_REASON_MIN} letras.`;
  } else if (reasonLength > PARAMETER_REASON_MAX) {
    reason = `O motivo pode ter até ${PARAMETER_REASON_MAX} letras.`;
  }
  return { value, reason };
}

/**
 * "23/11/2026 14:05 · Ana Lima · 50% → 30% · "motivo"". Com a chave, o 0 que desliga sai como
 * "Desligado" ("Desligado → 7 dias").
 */
export function changeLine(change: PlatformParameterChange, unit: string, key = ""): string {
  const label = (value: number) => parameterValueLabel({ key, unit }, value);
  const from = change.oldValue ?? change.defaultValue;
  const to = label(change.newValue);
  const range = from === null ? to : `${label(from)} → ${to}`;
  return `${formatInstantDateTime(change.createdAt)} · ${change.admin ?? "um admin"} · ${range} · "${change.reason}"`;
}
