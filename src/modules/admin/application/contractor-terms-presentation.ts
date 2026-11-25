import type {
  ContractorTermsSummary,
  TermsAcceptanceAdminView,
} from "@/modules/admin/infrastructure/contractor-terms-api";

/**
 * Textos do aceite dos termos no Admin (risco trabalhista F4, 6.2; A8; `ux-f3-f4.md` §6.7). Funções
 * puras. A versão é um código de dia ("2026-12-01") e aparece como dia civil ("01/12/2026").
 */

const SP_TZ = "America/Sao_Paulo";

export const TERMS_PENDING_FILTER_LABEL = "Não aceitou os termos novos";

const CHANNEL: Record<string, string> = { SITE: "site", APP: "app", OTHER: "outro" };

/** "2026-12-01" → "01/12/2026"; outro formato fica como veio. */
export function versionLabel(code: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(code);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : code;
}

/** "02/12 14h05" em Brasília. */
function dayHour(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: SP_TZ,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("day")}/${get("month")} ${get("hour")}h${get("minute")}`;
}

/**
 * "Termos: versão 01/12/2026 aceita por Carla Mendes em 02/12 14h05 (site, IP 200.1.2.3)" ou
 * "Ainda não aceitou a versão 01/12/2026". Sem o campo (chave desligada): `null`, nada aparece.
 */
export function termsAcceptanceLine(t: TermsAcceptanceAdminView | null | undefined): string | null {
  if (!t) return null;
  const version = versionLabel(t.versionCode);
  if (!t.accepted) return `Ainda não aceitou a versão ${version}`;
  const extra = [t.channel ? (CHANNEL[t.channel] ?? t.channel.toLowerCase()) : null, t.ip ? `IP ${t.ip}` : null]
    .filter(Boolean)
    .join(", ");
  return `Termos: versão ${version} aceita por ${t.byName} em ${dayHour(t.at)}${extra ? ` (${extra})` : ""}`;
}

/** A empresa conta como "não aceitou" só quando a API mandou o campo (chave ligada) e `accepted` é falso. */
export function isTermsPending(t: TermsAcceptanceAdminView | null | undefined): boolean {
  return !!t && t.accepted === false;
}

/**
 * "132 de 240 empresas ativas aceitaram a versão 01/12/2026. Fonte: aceites gravados até 24/11 14h05."
 * (cada empresa da lista é uma loja: a conta da API é por loja ativa; a `calc` diz exatamente qual).
 */
export function termsSummaryText(s: ContractorTermsSummary): string | null {
  if (!s.version) return null;
  return `${s.accepted} de ${s.activeStores} empresas ativas aceitaram a versão ${versionLabel(s.version.code)}. Fonte: ${s.source} até ${dayHour(s.at)}.`;
}
