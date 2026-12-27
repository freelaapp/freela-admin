/**
 * Regras puras do preço combinado por loja e do Pix da renovação (21/12/2026).
 * Sem React e sem rede: tudo aqui é testável isolado.
 *
 * Contrato: docs_roadmap/2026-12-21-lote-dia/08-preco-combinado.md (seções 4 e 8.1).
 * O valor cobrado é decidido SÓ pela API. Aqui só se lê o que ela mandou e se
 * converte o que o admin digita ("199,00") em centavos inteiros.
 */
import { formatCents } from "@/lib/money";
import type { ApiError } from "../infrastructure/api-error";
import type {
  AdminPlanCardView,
  AdminPlanCharge,
  PlanPriceCard,
  StoreOpenCharge,
  StorePlanPrice,
} from "../infrastructure/subscriptions-api";
import { liveCardStatus, planCardAmountInCents } from "./plan-card";
import { planChargePlanLabel, type PixPlanOption } from "./plan-charge";

const has = (map: object, key: string) => Object.prototype.hasOwnProperty.call(map, key);

/** Faixa aceita pela API (CHECK `store_plan_prices_range`): R$ 1,00 a R$ 9.999,99. */
export const PLAN_PRICE_MIN_CENTS = 100;
export const PLAN_PRICE_MAX_CENTS = 999_999;
/** Motivo: pelo menos 3 letras (depois de tirar os espaços das pontas), até 300. */
export const PLAN_PRICE_REASON_MIN = 3;
export const PLAN_PRICE_REASON_MAX = 300;

// ─── O que o admin digita ───────────────────────────────────────────────────

/**
 * "199,00" → 19900; "1.234,56" → 123456; "R$ 49,9" → 4990; "199" → 19900.
 * Sempre centavos INTEIROS (a API recusa número quebrado com 400).
 * Vazio, negativo, letras ou mais de 2 casas → `null`.
 */
export function parsePlanPriceInput(raw: string): number | null {
  const text = raw.replace(/R\$/gi, "").replace(/\s/g, "");
  if (!text) return null;
  let reais: string;
  let centavos: string;
  if (text.includes(",")) {
    // Vírgula decimal; ponto só como milhar, em grupos de 3.
    const match = /^(\d{1,3}(?:\.\d{3})+|\d+),(\d{1,2})$/.exec(text);
    if (!match) return null;
    reais = match[1].replace(/\./g, "");
    centavos = match[2];
  } else {
    // Sem vírgula: "199" ou "199.5" (ponto decimal, como no teclado numérico).
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
    if (!match) return null;
    reais = match[1];
    centavos = match[2] ?? "";
  }
  const cents = Number(reais) * 100 + Number(centavos.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

/** Valor do campo ao abrir "Trocar": 19900 → "199,00" (sem milhar, para o campo aceitar de volta). */
export function centsToPriceInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** Texto do erro do campo de valor; `null` = valor bom. */
export function planPriceInputError(cents: number | null): string | null {
  if (cents === null) return "Digite o valor por mês, como 199,00.";
  if (cents < PLAN_PRICE_MIN_CENTS || cents > PLAN_PRICE_MAX_CENTS) {
    return "O valor tem de ficar entre R$ 1,00 e R$ 9.999,99.";
  }
  return null;
}

/** Motivo aceito pela API: 3 letras ou mais, até 300, sem contar os espaços das pontas. */
export function isPlanPriceReasonOk(reason: string): boolean {
  const trimmed = reason.trim();
  return trimmed.length >= PLAN_PRICE_REASON_MIN && trimmed.length <= PLAN_PRICE_REASON_MAX;
}

// ─── Rótulos ────────────────────────────────────────────────────────────────

/** Nome do plano: o que a API mandou, senão o rótulo do painel. */
export function planPriceName(price: Pick<StorePlanPrice, "planCode" | "planName">): string {
  return price.planName?.trim() || planChargePlanLabel(price.planCode);
}

/** "R$ 199,00 (catálogo R$ 299,00)" com preço combinado; "R$ 299,00" sem. */
export function planPriceAdminLabel(input: {
  amountInCents: number;
  catalogPriceInCents: number;
}): string {
  return input.amountInCents === input.catalogPriceInCents
    ? formatCents(input.amountInCents)
    : `${formatCents(input.amountInCents)} (catálogo ${formatCents(input.catalogPriceInCents)})`;
}

/** Tem preço combinado valendo nesta linha. */
export function hasStorePrice(price: Pick<StorePlanPrice, "source" | "storePriceInCents">): boolean {
  return price.source === "STORE" && price.storePriceInCents !== null;
}

/**
 * A linha do plano na seção "Preço combinado":
 * - sem preço: "Vip · R$ 69,90/mês, preço da tabela";
 * - com preço: "Premium · R$ 199,00/mês (catálogo R$ 299,00)";
 * - plano fora de venda com preço: "Básico (fora de venda) · R$ 49,90/mês".
 */
export function planPriceRowText(price: StorePlanPrice): string {
  const name = planPriceName(price);
  if (!price.isActive) {
    return `${name} (fora de venda) · ${formatCents(price.chargedPriceInCents)}/mês`;
  }
  if (!hasStorePrice(price)) {
    return `${name} · ${formatCents(price.chargedPriceInCents)}/mês, preço da tabela`;
  }
  return `${name} · ${formatCents(price.chargedPriceInCents)}/mês (catálogo ${formatCents(price.catalogPriceInCents)})`;
}

/**
 * Conta ao vivo do formulário:
 * "A empresa vai pagar R$ 199,00 por mês no Premium (catálogo R$ 299,00, R$ 100,00 a menos)."
 */
export function planPriceDeltaText(input: {
  amountInCents: number;
  catalogPriceInCents: number;
  planName: string;
}): string {
  const { amountInCents, catalogPriceInCents, planName } = input;
  const catalog = `catálogo ${formatCents(catalogPriceInCents)}`;
  const diff = amountInCents - catalogPriceInCents;
  const tail =
    diff === 0
      ? `${catalog}, o mesmo valor`
      : `${catalog}, ${formatCents(Math.abs(diff))} ${diff < 0 ? "a menos" : "a mais"}`;
  return `A empresa vai pagar ${formatCents(amountInCents)} por mês no ${planName} (${tail}).`;
}

/**
 * Valor combinado ACIMA da tabela: os apps 1.0.58 e 1.0.59 mostram o da tabela no
 * cartão do plano e só mostram o valor real no Pix (seção 8.3 do desenho).
 */
export function oldAppsWarning(input: {
  amountInCents: number;
  catalogPriceInCents: number;
}): string | null {
  if (input.amountInCents <= input.catalogPriceInCents) return null;
  return `Nos aplicativos antigos (1.0.58 e 1.0.59), o cartão do plano ainda mostra ${formatCents(input.catalogPriceInCents)}. O Pix sai com ${formatCents(input.amountInCents)}, e a empresa vê esse valor antes de pagar.`;
}

// ─── Datas em Brasília ──────────────────────────────────────────────────────

const SP_TZ = "America/Sao_Paulo";

const brtParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: SP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function brtFields(iso: string): Record<string, number> | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const out: Record<string, number> = {};
  for (const part of brtParts.formatToParts(date)) {
    if (part.type !== "literal") out[part.type] = Number(part.value);
  }
  return out;
}

const two = (n: number) => String(n).padStart(2, "0");

/** "2027-01-20" → "20/01/2027", lido pelo texto (sem `new Date`, que cairia no dia anterior em Brasília). */
export function isoDayLabel(day: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "—";
}

/** Dia de Brasília de um instante: "2027-02-20T02:59:59.999Z" → "19/02/2027". */
export function brtDayLabel(iso: string | null | undefined): string {
  const f = iso ? brtFields(iso) : null;
  return f ? `${two(f.day)}/${two(f.month)}/${f.year}` : "—";
}

/**
 * Primeiro dia pago por um Pix de renovação, a partir do instante em que o ciclo
 * pago começa (o fim do ciclo de agora). O ciclo termina às 23:59:59 de Brasília
 * (`.000` ou `.999`): aí o primeiro dia pago é o SEGUINTE. Senão, o próprio dia.
 * "2027-01-20T02:59:59.999Z" (19/01 23:59:59 em Brasília) → "20/01/2027".
 */
export function coversFromDayLabel(iso: string | null | undefined): string {
  const f = iso ? brtFields(iso) : null;
  if (!f) return "—";
  const endOfDay = f.hour === 23 && f.minute === 59 && f.second >= 59;
  const day = new Date(Date.UTC(f.year, f.month - 1, f.day + (endOfDay ? 1 : 0)));
  return `${two(day.getUTCDate())}/${two(day.getUTCMonth() + 1)}/${day.getUTCFullYear()}`;
}

/** "22/01/2027, 23h59" em Brasília (validade do Pix). */
export function validUntilLabel(iso: string | null | undefined): string {
  const f = iso ? brtFields(iso) : null;
  return f ? `${two(f.day)}/${two(f.month)}/${f.year}, ${two(f.hour)}h${two(f.minute)}` : "—";
}

/** "de 20/01/2027 a 19/02/2027" de um Pix de renovação; dias prontos da API têm preferência. */
export function renewalPeriodLabel(charge: {
  coversPeriodStart?: string | null;
  coversPeriodEnd?: string | null;
  coversFromDate?: string | null;
  coversUntilDate?: string | null;
}): string {
  const from = charge.coversFromDate
    ? isoDayLabel(charge.coversFromDate)
    : coversFromDayLabel(charge.coversPeriodStart);
  const until = charge.coversUntilDate
    ? isoDayLabel(charge.coversUntilDate)
    : brtDayLabel(charge.coversPeriodEnd);
  return `de ${from} a ${until}`;
}

// ─── Pix em aberto com o valor antigo ───────────────────────────────────────

/** Pix de renovação (o outro tipo é a troca de plano, `UPGRADE`). */
export const isRenewalCharge = (charge: Pick<StoreOpenCharge, "kind">) => charge.kind === "RENEWAL";

/**
 * Caixa amarela da seção "Preço combinado" (8.1.2):
 * "Há um Pix em aberto com o valor antigo: R$ 299,00 (Premium, renovação de
 * 20/01/2027 a 19/02/2027). O valor de agora é R$ 199,00. O Pix não muda
 * sozinho, porque a empresa pode já estar com o código."
 */
export function oldPriceChargeText(charge: StoreOpenCharge): string {
  const plan = planChargePlanLabel(charge.planCode);
  const what = isRenewalCharge(charge)
    ? `${plan}, renovação ${renewalPeriodLabel(charge)}`
    : `${plan}, troca de plano, vale até ${validUntilLabel(charge.expiresAt)}`;
  return `Há um Pix em aberto com o valor antigo: ${formatCents(charge.amountInCents)} (${what}). O valor de agora é ${formatCents(charge.currentPriceInCents)}. O Pix não muda sozinho, porque a empresa pode já estar com o código.`;
}

/** "Este Pix tem o valor antigo (R$ 299,00). O valor de agora é R$ 199,00." */
export function oldPriceLine(amountInCents: number, currentPriceInCents: number): string {
  return `Este Pix tem o valor antigo (${formatCents(amountInCents)}). O valor de agora é ${formatCents(currentPriceInCents)}.`;
}

// ─── Cartão com o valor antigo (seção 9.2) ──────────────────────────────────

/**
 * O cartão do plano agora: o que a troca de preço devolveu, corrigido pela leitura
 * do cartão da loja quando ela já chegou (o admin pode desligar o cartão ou gerar
 * outro link com o aviso na tela).
 */
export function planPriceCardNow(
  saved: PlanPriceCard,
  planCode: string,
  current: Pick<AdminPlanCardView, "status" | "planCode" | "amountInCents"> | null | undefined,
): PlanPriceCard | null {
  if (current === undefined) return saved;
  const status = liveCardStatus(current);
  if (!current || !status) return null;
  if (current.planCode !== planCode) return saved;
  return {
    status: status === "ACTIVE" ? "ON" : "PENDING",
    amountInCents: current.amountInCents,
    fee: saved.fee,
  };
}

/**
 * Aviso depois de definir ou tirar o preço de uma loja com cartão: o Asaas cobra o
 * valor de quando o cartão foi cadastrado. `null` = sem cartão, ou o valor é o mesmo.
 */
export function oldPriceCardText(
  card: PlanPriceCard | null | undefined,
  chargedPriceInCents: number,
): string | null {
  if (!card) return null;
  // O cartão cobra o preço mais a taxa: compara com o preço novo já com ela.
  const amountNow = planCardAmountInCents(chargedPriceInCents, card.fee);
  if (card.amountInCents === amountNow) return null;
  const old = formatCents(card.amountInCents);
  const now = formatCents(amountNow) + (card.fee ? " (com a taxa do cartão)" : "");
  // Com o cartão ligado a API recusa link novo (`CARD_ALREADY_ON`): primeiro desliga.
  return card.status === "ON"
    ? `Esta empresa paga no cartão ${old} por mês. O cartão continua com o valor antigo. Para passar a ${now}, desligue o cartão e gere um link novo.`
    : `Há um link do cartão em aberto com ${old} por mês. Para passar a ${now}, cancele esse link e gere outro.`;
}

// ─── Bloco "Cobrar por Pix" (troca de plano) com o preço desta empresa ──────
// Desenho: 08-preco-combinado.md, 8.1.4. A API cobra no Pix de troca o preço
// combinado da loja (senão o da tabela). A tela mostra esse mesmo valor.

/** Opção do Pix de troca com o valor que a API vai cobrar desta empresa. */
export interface PricedPixPlanOption extends PixPlanOption {
  /** Mensalidade da tabela de planos. */
  catalogPriceInCents: number;
  /** `true` = esta empresa tem preço combinado neste plano: `priceInCents` é ele. */
  storePrice: boolean;
}

const findPrice = (prices: readonly StorePlanPrice[] | null | undefined, planCode: string) =>
  prices?.find((price) => price.planCode === planCode) ?? null;

/**
 * Troca o valor das opções pelo que a API cobra desta empresa (`chargedPriceInCents`).
 * Quais planos entram e a ordem NÃO mudam: continuam pela tabela (R3), em
 * `pixPlanOptions`. Sem a lista da loja, ou plano fora dela: o valor da tabela.
 *
 * Rótulo curto, para a pílula caber numa linha no celular: "Premium · R$ 199,00/mês".
 * A tabela ("catálogo R$ 299,00") aparece na frase logo abaixo (`pixPlanValueText`).
 */
export function withStorePrices(
  options: readonly PixPlanOption[],
  storePrices: readonly StorePlanPrice[] | null | undefined,
): PricedPixPlanOption[] {
  return options.map((option) => {
    const price = findPrice(storePrices, option.value);
    if (!price) {
      return { ...option, catalogPriceInCents: option.priceInCents, storePrice: false };
    }
    return {
      value: option.value,
      label: `${planChargePlanLabel(option.value)} · ${formatCents(price.chargedPriceInCents)}/mês`,
      priceInCents: price.chargedPriceInCents,
      catalogPriceInCents: price.catalogPriceInCents,
      storePrice: hasStorePrice(price),
    };
  });
}

/** "(catálogo R$ 299,00)" quando o valor é outro; vazio quando é o mesmo. */
const catalogNote = (amountInCents: number, catalogPriceInCents: number) =>
  amountInCents === catalogPriceInCents ? "" : ` (catálogo ${formatCents(catalogPriceInCents)})`;

/**
 * De onde vem o valor do Pix que vai ser gerado. Sem preço combinado, o texto de antes.
 * "Valor: R$ 199,00, o preço combinado desta empresa para o Premium (catálogo R$ 299,00). …"
 */
export function pixPlanValueText(option: PricedPixPlanOption): string {
  const name = planChargePlanLabel(option.value);
  const value = formatCents(option.priceInCents);
  return option.storePrice
    ? `Valor: ${value}, o preço combinado desta empresa para o ${name}${catalogNote(option.priceInCents, option.catalogPriceInCents)}. Sem proporcional. O Pix vale por 24 horas.`
    : `Valor: ${value}, a mensalidade cheia do plano ${name} na tabela de planos. Sem proporcional. O Pix vale por 24 horas.`;
}

/**
 * Valor do Pix de troca em aberto e de onde ele vem.
 *
 * - Sem a lista da loja (API sem preço combinado) ou plano fora dela: o texto de antes.
 * - O Pix cobra outro número que o de agora: diz só que o valor foi gravado ao gerar
 *   (a origem não dá para saber) e dá a linha do valor antigo. Com `canPixAgain`
 *   (o bloco gera outro Pix deste plano depois de cancelar), diz como cobrar o novo.
 * - Igual ao preço combinado: "o preço combinado desta empresa…".
 * - Igual à tabela, sem preço combinado: o texto de antes.
 */
export function livePlanChargeValue(
  charge: Pick<AdminPlanCharge, "planCode" | "amountInCents">,
  storePrices: readonly StorePlanPrice[] | null | undefined,
  canPixAgain = true,
): { text: string; oldPriceText: string | null } {
  const name = planChargePlanLabel(charge.planCode);
  const tableText = `Valor: mensalidade cheia do plano ${name}, da tabela de planos, lida na hora de gerar. Sem proporcional.`;
  const recordedText = `Valor: ${formatCents(charge.amountInCents)}, gravado no Pix na hora de gerar. Sem proporcional.`;
  const price = findPrice(storePrices, charge.planCode);
  if (!price) return { text: tableText, oldPriceText: null };

  if (charge.amountInCents !== price.chargedPriceInCents) {
    return {
      text: recordedText,
      oldPriceText: canPixAgain
        ? `${oldPriceLine(charge.amountInCents, price.chargedPriceInCents)} Para cobrar o valor novo, cancele este Pix e gere outro.`
        : oldPriceLine(charge.amountInCents, price.chargedPriceInCents),
    };
  }
  if (hasStorePrice(price)) {
    return {
      text: `Valor: ${formatCents(charge.amountInCents)}, o preço combinado desta empresa para o ${name}${catalogNote(charge.amountInCents, price.catalogPriceInCents)}, lido na hora de gerar. Sem proporcional.`,
      oldPriceText: null,
    };
  }
  return {
    text: charge.amountInCents === price.catalogPriceInCents ? tableText : recordedText,
    oldPriceText: null,
  };
}

// ─── Erros ──────────────────────────────────────────────────────────────────

const PRICE_ERROR_TEXT: Record<string, string> = {
  PLAN_NOT_PRICEABLE: "Só dá para combinar preço de plano pago e ativo.",
  INVALID_PRICE: "O valor tem de ficar entre R$ 1,00 e R$ 9.999,99.",
  REASON_REQUIRED: "Escreva o motivo (pelo menos 3 letras).",
};

/** Texto do erro ao salvar ou tirar o preço. Código desconhecido: "Não deu para salvar." */
export function planPriceErrorMessage(
  error: Pick<ApiError, "status" | "code" | "message">,
  fallback = "Não deu para salvar. Tente de novo.",
): string {
  if (error.code && has(PRICE_ERROR_TEXT, error.code)) return PRICE_ERROR_TEXT[error.code];
  // "Loja não encontrada." da própria rota sai como a API escreveu.
  if (error.status === 404 && error.message && !error.message.startsWith("Cannot ")) {
    return error.message;
  }
  return fallback;
}

/**
 * Texto do erro ao gerar o Pix da renovação. A API já escreve cada recusa em
 * português simples (seção 6.2 do desenho), e algumas dizem o que fazer agora
 * ("Gere de novo agora…"): o texto dela vai como veio. Sem texto, ou com a
 * resposta crua de rota inexistente ("Cannot POST …"), o texto simples.
 */
export function renewalChargeErrorMessage(
  error: Pick<ApiError, "message">,
  fallback = "Não deu para gerar o Pix. Tente de novo.",
): string {
  const message = error.message?.trim();
  if (!message || message.startsWith("Cannot ")) return fallback;
  return message;
}
