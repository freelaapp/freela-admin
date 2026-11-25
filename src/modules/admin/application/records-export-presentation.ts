import type { ApiError } from "@/modules/admin/infrastructure/api-error";

/**
 * Exportar registros e o CSV dos convites (risco trabalhista F4, 6.3; A1 e A5). Validação local do
 * diálogo (a mesma regra da API: o motivo conta 10 caracteres ou mais, depois de tirar os espaços das
 * pontas, como o `char_length(btrim(reason))` do CHECK) e os textos dos erros da API.
 */

export const EXPORT_REASON_MIN = 10;
/** A API recusa período acima de 6 anos (`RECORDS_PERIOD_INVALID`). */
export const EXPORT_MAX_YEARS = 6;
/** Teto de vagas por arquivo (`RECORDS_EXPORT_TOO_LARGE`). */
export const EXPORT_MAX_VACANCIES = 500;

export type ExportFormErrors = Partial<Record<"from" | "to" | "reason", string>>;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Caracteres (pontos de código), não unidades UTF-16. */
export function reasonLength(reason: string | null | undefined): number {
  return Array.from((reason ?? "").trim()).length;
}

function addYears(day: string, years: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y + years, m - 1, d)).toISOString().slice(0, 10);
}

export function validateExportForm(input: {
  from: string;
  to: string;
  reason: string;
  legalHoldId: string | null;
}): ExportFormErrors {
  const errors: ExportFormErrors = {};
  if (!DAY.test(input.from)) errors.from = "Escolha a data de início.";
  if (!DAY.test(input.to)) errors.to = "Escolha a data de fim.";
  if (!errors.from && !errors.to) {
    if (input.from > input.to) errors.to = "A data de fim vem depois da de início.";
    else if (input.to > addYears(input.from, EXPORT_MAX_YEARS)) {
      errors.to = `O período pode ter até ${EXPORT_MAX_YEARS} anos.`;
    }
  }
  if (!input.legalHoldId && reasonLength(input.reason) < EXPORT_REASON_MIN) {
    errors.reason = "Escreva o motivo com 10 letras ou mais, ou escolha uma retenção aberta.";
  }
  return errors;
}

/** "Arquivo grande demais (612 vagas). Escolha um período menor (até 500 vagas)." */
export function tooLargeText(vacancies: number | null, max: number = EXPORT_MAX_VACANCIES): string {
  const count = vacancies !== null ? ` (${vacancies} vagas)` : "";
  return `Arquivo grande demais${count}. Escolha um período menor (até ${max} vagas).`;
}

function numberAt(obj: unknown, key: string): number | null {
  if (!obj || typeof obj !== "object") return null;
  const v = (obj as Record<string, unknown>)[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** O texto do erro da exportação, a partir do corpo da API já lido (`apiErrorOf`). */
export function exportErrorText(err: ApiError): string {
  switch (err.code) {
    case "RECORDS_EXPORT_TOO_LARGE": {
      const details = err.extra.details;
      return tooLargeText(numberAt(details, "vacancies"), numberAt(details, "max") ?? EXPORT_MAX_VACANCIES);
    }
    case "RECORDS_EXPORT_REASON_REQUIRED":
      return err.message ?? "Diga o motivo da exportação (10 letras ou mais) ou escolha uma retenção aberta.";
    case "RECORDS_PERIOD_INVALID":
      return err.message ?? "Período inválido. Confira as datas (até 6 anos).";
    case "FEATURE_DISABLED":
      return "Os registros de prova ainda não estão ligados.";
    default:
      if (err.status === 403) return err.message ?? 'Seu usuário não tem acesso à área "Registros de prova".';
      return err.message ?? "Não foi possível baixar o arquivo. Tente de novo.";
  }
}
