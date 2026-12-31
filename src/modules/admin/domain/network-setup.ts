/**
 * Regras puras do assistente de rede e da "Semana sem taxa" (DECISOES 01/12/2026, seção 4).
 * Sem React e sem rede: tudo aqui é testável isolado.
 */
import { apiErrorOf, type ApiError } from "../infrastructure/api-error";
import { todaySaoPauloDateInput } from "./fixed-job-trial";
import { isNovaStore, NOVA_TABLE_LABEL, planName, type OfferFields } from "./plan-display";

/** Teto de tempo de um bloco de 5 lojas: acima dos ~52 s previstos pela API e abaixo dos 90 s do nginx. */
export const CREATE_BLOCK_TIMEOUT_MS = 85_000;

/** Teto de CNPJs por colagem e de lojas por chamada à API. */
export const MAX_CNPJS = 50;
export const UNITS_PER_REQUEST = 5;
export const DEFAULT_WAIVER_DAYS = 7;
export const MIN_WAIVER_DAYS = 1;
export const MAX_WAIVER_DAYS = 31;
export const NOTE_MIN = 3;
export const NOTE_MAX = 300;

// ─── CNPJs colados ──────────────────────────────────────────────────────────

export interface ParsedCnpjs {
  /** 14 dígitos, sem repetidos, no máximo `MAX_CNPJS`, na ordem colada. */
  cnpjs: string[];
  /** Linhas que não têm 14 dígitos (texto original), para a pessoa corrigir. */
  invalid: string[];
  /** CNPJs que apareceram mais de uma vez (só os dígitos; cada um listado uma vez). */
  duplicates: string[];
  /** Quantos CNPJs válidos ficaram de fora por passar do teto. */
  exceeded: number;
}

/**
 * Um CNPJ por linha, com ou sem máscara. Vírgula e ponto e vírgula também separam
 * (colagem de planilha). O dígito verificador quem confere é a API (cnpj-check).
 */
export function parseCnpjs(text: string, max: number = MAX_CNPJS): ParsedCnpjs {
  const seen = new Set<string>();
  const dup = new Set<string>();
  const ordered: string[] = [];
  const invalid: string[] = [];

  for (const raw of text.split(/[\r\n;,]+/)) {
    const line = raw.trim();
    if (!line) continue;
    const digits = line.replace(/\D/g, "");
    if (digits.length !== 14) {
      // Linha sem nenhum dígito (cabeçalho da planilha, por exemplo) é ignorada.
      if (digits.length > 0) invalid.push(line);
      continue;
    }
    if (seen.has(digits)) {
      dup.add(digits);
      continue;
    }
    seen.add(digits);
    ordered.push(digits);
  }

  return {
    cnpjs: ordered.slice(0, max),
    invalid,
    duplicates: [...dup],
    exceeded: Math.max(0, ordered.length - max),
  };
}

export function formatCnpj(value: string | null | undefined): string {
  if (!value) return "—";
  const d = value.replace(/\D/g, "");
  if (d.length !== 14) return value;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

// ─── Blocos de criação ──────────────────────────────────────────────────────

/** Divide em blocos de até `size` (a API aceita 5 lojas por chamada). */
export function buildBlocks<T>(items: readonly T[], size: number = UNITS_PER_REQUEST): T[][] {
  if (size < 1) throw new Error("O tamanho do bloco deve ser pelo menos 1.");
  const blocks: T[][] = [];
  for (let i = 0; i < items.length; i += size) blocks.push(items.slice(i, i + size));
  return blocks;
}

// ─── Nome da loja ───────────────────────────────────────────────────────────

const UNIT_NAME_MAX = 160;

/**
 * Nome sugerido: "<rede> – <bairro>" em todas as linhas (D7). O nome fantasia da Receita vem em
 * maiúsculas, sem acento e muitas vezes igual ao da rede ("ACAI EXEMPLO"), então não vira o nome:
 * a tela mostra como dica ("Na Receita: ..."). Editável na tela.
 */
export function defaultUnitName(input: {
  tradeName?: string | null;
  networkName: string;
  neighborhood?: string | null;
}): string {
  const name = [input.networkName.trim(), input.neighborhood?.trim()].filter(Boolean).join(" – ");
  return name.slice(0, UNIT_NAME_MAX);
}

// ─── Linha da conferência: completa o suficiente para criar? ────────────────

export interface UnitDraft {
  name: string;
  zipCode: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  uf: string;
}

export const UNIT_FIELD_LABEL: Record<string, string> = {
  cnpj: "CNPJ",
  name: "Nome",
  zipCode: "CEP",
  street: "Rua",
  number: "Número",
  complement: "Complemento",
  neighborhood: "Bairro",
  city: "Cidade",
  uf: "UF",
  email: "E-mail",
  phone: "Celular",
  search: "Busca",
  note: "Motivo",
  untilDate: "Data final",
  days: "Dias",
  storeIds: "Lojas",
};

/** Campos obrigatórios que ainda estão vazios ou inválidos (a API não aceita valor padrão). */
export function missingUnitFields(draft: UnitDraft): string[] {
  const missing: string[] = [];
  if (!draft.name.trim()) missing.push("name");
  if (draft.zipCode.replace(/\D/g, "").length !== 8) missing.push("zipCode");
  if (!draft.street.trim()) missing.push("street");
  if (!draft.number.trim()) missing.push("number");
  if (!draft.neighborhood.trim()) missing.push("neighborhood");
  if (!draft.city.trim()) missing.push("city");
  if (draft.uf.trim().length !== 2) missing.push("uf");
  return missing;
}

// ─── Semana sem taxa: datas em Brasília ─────────────────────────────────────

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function ymdParts(ymd: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) throw new Error(`Data inválida: ${ymd}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Soma dias a um `AAAA-MM-DD` sem passar por fuso (calendário puro). */
export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymdParts(ymd);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Último dia sem taxa: o dia 1 é HOJE em Brasília, então `dias = 7` termina daqui a 6 dias.
 * 23:30 em Brasília ainda é "hoje" (02:30Z do dia seguinte), e 00:30 já é o dia novo.
 */
export function waiverUntilDate(days: number, now: Date = new Date()): string {
  if (!Number.isInteger(days) || days < MIN_WAIVER_DAYS || days > MAX_WAIVER_DAYS) {
    throw new Error(`Dias deve ser um inteiro de ${MIN_WAIVER_DAYS} a ${MAX_WAIVER_DAYS}.`);
  }
  return addDaysYmd(todaySaoPauloDateInput(now), days - 1);
}

/** "07/12" a partir de `AAAA-MM-DD`. */
export function formatYmdShort(ymd: string): string {
  const [, m, d] = ymdParts(ymd);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** "seg, 07/12" a partir de `AAAA-MM-DD`. */
export function formatYmdWithWeekday(ymd: string): string {
  const [y, m, d] = ymdParts(ymd);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}, ${formatYmdShort(ymd)}`;
}

/** Frase mostrada ANTES do clique: até quando vale e quando a taxa volta. */
export function waiverRangeText(untilDate: string): string {
  return `Sem taxa em turnos até ${formatYmdWithWeekday(untilDate)}; volta à taxa do plano em ${formatYmdWithWeekday(addDaysYmd(untilDate, 1))}.`;
}

/** Valida os "dias" digitados; `null` quando não é um inteiro de 1 a 31. */
export function parseWaiverDays(raw: string): number | null {
  if (!/^\d{1,2}$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return n >= MIN_WAIVER_DAYS && n <= MAX_WAIVER_DAYS ? n : null;
}

export function isValidNote(note: string): boolean {
  const len = note.trim().length;
  return len >= NOTE_MIN && len <= NOTE_MAX;
}

// ─── Seleção das lojas ──────────────────────────────────────────────────────

/**
 * Taxa em % da TABELA ANTIGA (FREE 20, BASIC 10, VIP 10, ENTERPRISE 0). Só
 * empresa antiga passa por aqui: a API de hoje não manda a nominal durante a
 * semana sem taxa. Empresa da tabela nova paga taxa em reais, escrita pela API.
 */
const LEGACY_FEE_BY_PLAN: Record<string, number> = { FREE: 20, BASIC: 10, VIP: 10, ENTERPRISE: 0 };

/** Taxa do plano (sem a semana sem taxa); `null` em plano desconhecido ou tabela nova. */
export function nominalFeePercent(planCode: string, store?: OfferFields): number | null {
  if (isNovaStore(store)) return null;
  return LEGACY_FEE_BY_PLAN[planCode] ?? null;
}

export interface SelectableStore extends OfferFields {
  storeId: string;
  isMatriz: boolean;
  isActive?: boolean;
  planCode?: string;
  feeWaiver?: { untilDate: string } | null;
}

export type GrantRowKind = "new" | "extends" | "shortens" | "planZero" | "inactive" | "newTable";

/** O que o lote faria com a loja se a nova data fosse `untilDate`. */
export function grantRowKind(store: SelectableStore, untilDate: string | null): GrantRowKind {
  if (store.isActive === false) return "inactive";
  // A API pula loja da tabela nova no lote da semana sem taxa (contrato 02, 1.7).
  if (isNovaStore(store)) return "newTable";
  if (store.planCode !== undefined && nominalFeePercent(store.planCode) === 0) return "planZero";
  const current = store.feeWaiver?.untilDate;
  if (!current) return "new";
  // `AAAA-MM-DD` compara como texto. A API define a data (não soma): data nova menor encurta.
  return untilDate && current > untilDate ? "shortens" : "extends";
}

/**
 * Lojas pré-marcadas: ativa, que não é matriz, cujo plano cobra taxa e que não perderia dias
 * (semana atual terminando DEPOIS da data nova). Sem `untilDate`, só os três primeiros filtros.
 */
export function preselectStoreIds(stores: readonly SelectableStore[], untilDate: string | null = null): string[] {
  return stores
    .filter((s) => !s.isMatriz && ["new", "extends"].includes(grantRowKind(s, untilDate)))
    .map((s) => s.storeId);
}

/** Resumo mostrado antes do clique, com quem ganha e quem perde dias. */
export function grantSummaryText(
  stores: readonly SelectableStore[],
  selected: ReadonlySet<string>,
  untilDate: string,
): string {
  // Loja da tabela nova a API pula: não entra na conta nem na lista.
  const picked = stores.filter((s) => selected.has(s.storeId) && !isNovaStore(s));
  const extending = picked.filter((s) => grantRowKind(s, untilDate) === "extends");
  const shortening = picked.filter((s) => grantRowKind(s, untilDate) === "shortens");
  let text = `${picked.length} loja(s) ficam sem taxa em turnos até ${formatYmdWithWeekday(untilDate)}.`;
  if (extending.length > 0) text += ` ${extending.length} já tinha(m) semana sem taxa e passa(m) a essa data.`;
  if (shortening.length > 0) {
    const longest = shortening.map((s) => s.feeWaiver!.untilDate).sort().at(-1)!;
    text += ` ${shortening.length} perde(m) dias: ia(m) até ${formatYmdShort(longest)}.`;
  }
  return text;
}

/** Texto ao lado do nome da loja no diálogo; `tone` "warn" = âmbar (encurta). */
export function grantRowNote(
  store: SelectableStore,
  untilDate: string | null,
): { text: string; tone: "info" | "warn" } | null {
  const kind = grantRowKind(store, untilDate);
  const fee = store.planCode !== undefined ? nominalFeePercent(store.planCode) : null;
  const plan = store.planCode !== undefined ? planName(store.planCode, store) : null;
  if (kind === "newTable") {
    const why = "tabela nova: a semana sem taxa não vale";
    return { text: store.display ? `${store.display.name} · ${why}` : why, tone: "info" };
  }
  if (kind === "planZero") return { text: `${plan} · já sem taxa pelo plano`, tone: "info" };
  const base = plan && fee !== null ? `${plan} · ${fee}%` : null;
  const current = store.feeWaiver?.untilDate;
  const to = untilDate ? formatYmdShort(untilDate) : null;
  if (kind === "shortens" && current && to) {
    return { text: `até ${formatYmdShort(current)} → encurta para ${to}`, tone: "warn" };
  }
  if (kind === "extends" && current && to) {
    return { text: `até ${formatYmdShort(current)} → passa a ${to}`, tone: "info" };
  }
  return base ? { text: base, tone: "info" } : null;
}

// ─── Selo e textos de taxa ──────────────────────────────────────────────────

/** "Sem taxa · turnos até 07/12" (o selo da lista de Assinaturas e da rede). */
export function waiverBadgeLabel(feeWaiver: { untilDate: string } | null | undefined): string | null {
  return feeWaiver?.untilDate ? `Sem taxa · turnos até ${formatYmdShort(feeWaiver.untilDate)}` : null;
}

/** "0% em turnos até 07/12 · depois: 20%" com a isenção; senão só "20%". Tabela nova: a frase da API. */
export function feeCellText(input: {
  nominalPercent: number;
  effectivePercent?: number | null;
  feeWaiver?: { untilDate: string } | null;
} & OfferFields): string {
  // Tabela nova: a frase da API, nunca porcentagem.
  if (isNovaStore(input)) return input.display?.feeLabel || NOVA_TABLE_LABEL;
  const effective = input.effectivePercent ?? input.nominalPercent;
  if (input.feeWaiver?.untilDate) {
    return `${effective}% em turnos até ${formatYmdShort(input.feeWaiver.untilDate)} · depois: ${input.nominalPercent}%`;
  }
  return `${effective}%`;
}

// ─── Erros: dois formatos de `fields` ───────────────────────────────────────

/**
 * Nas rotas de rede `fields` é uma lista de nomes (`["cnpj"]`); nas de isenção é um mapa
 * campo → mensagens (`{ note: ["..."] }`). Os dois viram o mesmo formato.
 */
export function parseApiFields(raw: unknown): {
  names: string[];
  messages: Record<string, string[]>;
} {
  const names: string[] = [];
  const messages: Record<string, string[]> = {};
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && item) {
        names.push(item);
        messages[item] = messages[item] ?? [];
      }
    }
  } else if (raw && typeof raw === "object") {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      names.push(key);
      if (Array.isArray(value)) messages[key] = value.filter((v): v is string => typeof v === "string");
      else if (typeof value === "string") messages[key] = [value];
      else messages[key] = [];
    }
  }
  return { names, messages };
}

export interface ApiFailure extends Pick<ApiError, "status" | "code"> {
  message: string;
  fields: string[];
  fieldMessages: Record<string, string[]>;
}

export function readApiFailure(err: unknown, fallback: string): ApiFailure {
  const e = apiErrorOf(err);
  const { names, messages } = parseApiFields(e.extra.fields);
  return {
    status: e.status,
    code: e.code,
    message: e.message ?? fallback,
    fields: names,
    fieldMessages: messages,
  };
}

/**
 * Mensagem + o que corrigir: "Campos: CEP, Rua" ou as mensagens por campo. Em `storeIds` a API
 * manda os ids das lojas: com `storeNames` viram nomes (id desconhecido não aparece).
 */
export function describeFailure(failure: ApiFailure, storeNames?: ReadonlyMap<string, string>): string {
  const parts: string[] = [failure.message];
  const withMessages = failure.fields.filter((f) => failure.fieldMessages[f]?.length);
  if (withMessages.length > 0) {
    for (const f of withMessages) {
      if (f === "storeIds" && storeNames) {
        const names = failure.fieldMessages[f].map((id) => storeNames.get(id)).filter((n): n is string => !!n);
        if (names.length > 0) parts.push(`Lojas: ${names.join(", ")}.`);
        continue;
      }
      parts.push(`${UNIT_FIELD_LABEL[f] ?? f}: ${failure.fieldMessages[f].join("; ")}`);
    }
  } else if (failure.fields.length > 0) {
    parts.push(`Corrija: ${failure.fields.map((f) => UNIT_FIELD_LABEL[f] ?? f).join(", ")}.`);
  }
  return parts.join(" ");
}

const UNIT_ERROR_HINT: Record<string, string> = {
  CNPJ_INVALID: "Confira os números com o cliente e corrija o CNPJ.",
  CNPJ_NOT_FOUND: "A Receita não tem este CNPJ. Confira os números.",
  CNPJ_INACTIVE: "O CNPJ não está ativo na Receita; não dá para criar a loja.",
  CNPJ_ALREADY_REGISTERED: "Este CNPJ já tem cadastro na Freela fora desta rede. Fale com o time antes de seguir.",
  CNPJ_IN_OTHER_NETWORK: "Este CNPJ já é loja de outra rede.",
  UNIT_FIELDS_REQUIRED: "Preencha os campos indicados e tente de novo (só esta loja).",
  UNIT_FIELDS_INVALID: "Corrija os campos indicados e tente de novo (só esta loja).",
  UNIT_CONTACT_REQUIRED: "Informe e-mail e celular da loja, ou use os do dono.",
  ADDRESS_INCOMPLETE: "Complete o endereço na conferência e crie de novo.",
  DUPLICATE_IN_REQUEST: "O CNPJ apareceu duas vezes no lote; fica só uma.",
  NETWORK_HAS_NO_OWNER: "A rede está sem dono. Volte ao passo 1 e torne a matriz.",
  INTERNAL_ERROR: "Falha nossa. Tente de novo; as outras lojas não foram afetadas.",
};

/** Como corrigir um erro por loja (vazio quando não há dica própria). */
export function unitErrorHint(code: string): string {
  return UNIT_ERROR_HINT[code] ?? "";
}

// ─── Nome repetido entre as lojas do lote ───────────────────────────────────

const normalizeName = (name: string) =>
  name.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");

/** CNPJs cujo nome é igual ao de outra linha (o dono escolhe a loja pelo nome: trava até mudar). */
export function duplicateNameCnpjs(rows: ReadonlyArray<{ cnpj: string; name: string }>): Set<string> {
  const byName = new Map<string, string[]>();
  for (const row of rows) {
    const key = normalizeName(row.name);
    if (!key) continue;
    byName.set(key, [...(byName.get(key) ?? []), row.cnpj]);
  }
  const dup = new Set<string>();
  for (const cnpjs of byName.values()) if (cnpjs.length > 1) cnpjs.forEach((c) => dup.add(c));
  return dup;
}

/** Erro sem resposta do servidor (timeout, rede caiu): a criação pode ter acontecido. */
export function isNoResponse(failure: Pick<ApiFailure, "status">): boolean {
  return failure.status === null;
}


// ─── Matriz, contato do dono e textos da conferência ────────────────────────

/** Nome da rede sugerido: o da matriz sem o sufixo de unidade ("Açaí Exemplo - Centro" → "Açaí Exemplo"). */
export function suggestNetworkName(storeName: string): string {
  return storeName.split(/\s+[-–—]\s+/)[0].trim();
}

/** O que falta no cadastro do dono para as lojas herdarem o contato: ["e-mail", "celular"]. */
export function ownerContactMissing(contact: { email?: string | null; phone?: string | null }): string[] {
  const missing: string[] = [];
  if (!contact.email?.trim()) missing.push("e-mail");
  if (!contact.phone?.replace(/\D/g, "")) missing.push("celular");
  return missing;
}

const ISSUE_FIELD_WORDS: Record<string, string> = {
  zipCode: "CEP",
  street: "rua",
  number: "número",
  neighborhood: "bairro",
  city: "cidade",
  uf: "UF",
};

/** Troca nomes de campo em inglês, vindos da API na mensagem ("zipCode, number"), pelos rótulos da tela. */
export function humanizeIssueMessage(message: string): string {
  return message.replace(/\b(zipCode|street|number|neighborhood|city|uf)\b/g, (k) => ISSUE_FIELD_WORDS[k] ?? k);
}
