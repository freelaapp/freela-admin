/** Textos das listas do Admin, num lugar só, com as concordâncias. */

/** "50 pagamentos", "Nenhuma avaliação", "Não conseguimos carregar os pagamentos". */
export interface ListNoun {
  one: string;
  many: string;
  gender: "m" | "f";
  /** Com artigo: "os pagamentos". */
  the: string;
}

export type ListFailureKind = "network" | "forbidden" | "missing" | "busy" | "invalid";

/** Quanto tempo um total "cerca de" pode ter de guardado na API. */
const APPROX_WINDOW_MS = 5 * 60 * 1000;

export const formatCount = (value: number) => value.toLocaleString("pt-BR");

const counted = (value: number, noun: ListNoun) => `${formatCount(value)} ${value === 1 ? noun.one : noun.many}`;

export function footerText({
  shown,
  total,
  approx,
  hasMore,
  noun,
}: {
  shown: number;
  total: number | null;
  approx?: boolean;
  hasMore: boolean;
  noun: ListNoun;
}): string {
  if (shown === 1 && !hasMore) return `Mostrando 1 ${noun.one}`;
  if (!hasMore) return `Mostrando ${noun.gender === "f" ? "todas as" : "todos os"} ${counted(shown, noun)}`;
  if (total === null || shown >= total) return `Mostrando ${counted(shown, noun)}`;
  return `Mostrando ${formatCount(shown)} de ${approx ? "cerca de " : ""}${counted(total, noun)}`;
}

/** Hora de Brasília no formato "14h32". */
function hourOf(ms: number): string {
  return new Date(ms)
    .toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Sao_Paulo" })
    .replace(":", "h");
}

export function countedAtText(countedAt: number, approx: boolean): string {
  const when = approx ? `entre ${hourOf(countedAt - APPROX_WINDOW_MS)} e ${hourOf(countedAt)}` : `às ${hourOf(countedAt)}`;
  return `Contado no banco ${when}, com os filtros da tela.`;
}

export const emptySubject = (noun: ListNoun) => `${noun.gender === "f" ? "Nenhuma" : "Nenhum"} ${noun.one}`;

export function noMatchTitle(noun: ListNoun, activeText: string): string {
  return `${emptySubject(noun)} ${activeText || "com esses filtros"}.`;
}

export function noMatchHint(search: "letters" | "digits" | null, phone: boolean): string {
  if (search === "letters") return "Confira os acentos (“joao” não acha “João”) ou use menos letras.";
  if (search === "digits") {
    return phone ? "O telefone é procurado pelo começo. Digite o DDD primeiro." : "Confira os números digitados.";
  }
  return "Mude ou limpe os filtros.";
}

export function failureText(kind: ListFailureKind, noun: ListNoun): string {
  switch (kind) {
    case "forbidden":
      return "Seu acesso não inclui esta lista. Peça a liberação a quem cuida dos usuários do painel.";
    case "missing":
      return "Esta lista ainda não está disponível neste ambiente.";
    case "busy":
      return "Muitas buscas em pouco tempo. Espere um minuto e toque em Tentar de novo.";
    case "invalid":
      return "Não conseguimos usar esses filtros. Limpe os filtros e tente de novo.";
    default:
      return `Não conseguimos carregar ${noun.the}. Confira a conexão e toque em Tentar de novo.`;
  }
}

export function moreFailedText(shown: number): string {
  const kept = shown === 1 ? "A linha acima continua certa." : `As ${formatCount(shown)} linhas acima continuam certas.`;
  return `Não conseguimos carregar mais. ${kept}`;
}

/** `null` = nada a mostrar. Por diferença de totais só dá para afirmar "pelo menos". */
export function newRowsText(difference: number, exact: boolean, noun: { one: string; many: string }): string | null {
  if (difference === 0) return null;
  if (difference < 0) return exact ? null : "A lista mudou";
  const text = `${formatCount(difference)} ${difference === 1 ? noun.one : noun.many}`;
  return exact ? text : `Pelo menos ${text}`;
}

export function announceArrived(shown: number, total: number | null, noun: ListNoun): string {
  return total === null ? `Mostrando ${counted(shown, noun)}.` : `${counted(total, noun)}. Mostrando ${formatCount(shown)}.`;
}

export function announceMore(added: number, shown: number, total: number | null): string {
  const lines = added === 1 ? "Mais 1 linha" : `Mais ${formatCount(added)} linhas`;
  const of = total !== null && total >= shown ? ` de ${formatCount(total)}` : "";
  return `${lines}. Mostrando ${formatCount(shown)}${of}.`;
}

export const LIST_TEXTS = {
  searchLabel: "Buscar",
  clearSearch: "Limpar busca",
  phoneHint: "Para telefone, comece pelo DDD.",
  clearFilters: "Limpar filtros",
  clearAll: "Limpar busca e filtros",
  sortBy: "Ordenar por",
  refresh: "Atualizar",
  updating: "Atualizando…",
  loadMore: "Carregar mais",
  loading: "Carregando…",
  retry: "Tentar de novo",
  showCount: "Ver a conta",
  seeMore: "Ver mais",
  seeLess: "Ver menos",
  slow: "Ainda carregando. Buscar na base inteira pode levar alguns segundos.",
  restarted: "A lista mudou enquanto você olhava. Voltamos para o começo.",
  refreshFailed: "Não conseguimos atualizar. As linhas mostradas são as de antes.",
  droppedFilters: "O link tinha um filtro que não existe mais. Mostramos a lista sem ele.",
  invalidDates: "A data final precisa ser igual ou depois da inicial.",
} as const;

export const manyRowsText = (shown: number) =>
  `Você já abriu ${formatCount(shown)} linhas. Buscar ou filtrar costuma ser mais rápido.`;

export function searchTooShortText(min: { letters: number; digits: number }): string {
  return `Digite pelo menos ${min.letters} letras ou ${min.digits} números.`;
}
