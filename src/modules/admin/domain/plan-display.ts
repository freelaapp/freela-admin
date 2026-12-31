/**
 * Planos novos (contrato 02, seção 1): os campos que a API só manda para empresa
 * da tabela nova. Sem React e sem rede.
 *
 * Campo ausente = tela de hoje. Nome, preço e taxa vêm prontos da API: o painel
 * não monta frase nem calcula porcentagem para empresa nova.
 */
import { z } from "zod";

import { PLAN_LABEL } from "./assignable-plans";

export const NOVA_PRICE_TABLE = "nova_v2";
export const LEGACY_TABLE_LABEL = "Tabela antiga (2025)";
export const NOVA_TABLE_LABEL = "Tabela nova";

export const planDisplaySchema = z.object({
  name: z.string().min(1),
  priceLabel: z.string().optional(),
  quotaLabel: z.string().optional(),
  feeLabel: z.string().optional(),
  footnote: z.string().optional(),
});

export const quotaCycleSchema = z.object({
  startsAt: z.string(),
  endsAt: z.string(),
  /** `null` = Grátis, sem cota. */
  included: z.number().nullable(),
  effective: z.number(),
  upcoming: z.number(),
  extrasCharged: z.number(),
  extrasChargedInCents: z.number(),
  label: z.string(),
  detail: z.string().nullable(),
  extrasLabel: z.string().nullable(),
  /** A conta escrita: de onde vem o número. */
  calc: z.string(),
  suggestion: z
    .object({ planCode: z.string(), title: z.string(), body: z.string() })
    .nullable()
    .catch(null),
});

export type PlanDisplay = z.infer<typeof planDisplaySchema>;
export type QuotaCycle = z.infer<typeof quotaCycleSchema>;

export interface OfferFields {
  priceTable?: string;
  priceTableLabel?: string;
  /** Código de fora da oferta: `FREE`, `PREMIUM_15`… */
  publicPlanCode?: string;
  display?: PlanDisplay;
}

/**
 * Empresa da tabela nova. `priceTable` manda; sem ele, os blocos que só a
 * tabela nova tem (as rotas de rede podem mandar só esses).
 */
export function isNovaStore(row: OfferFields | null | undefined): boolean {
  if (!row) return false;
  if (row.priceTable) return row.priceTable === NOVA_PRICE_TABLE;
  return Boolean(row.display || row.publicPlanCode);
}

export function priceTableLabel(row: OfferFields | null | undefined): string {
  if (!isNovaStore(row)) return LEGACY_TABLE_LABEL;
  return row?.priceTableLabel || NOVA_TABLE_LABEL;
}

/**
 * Nome do plano: o da API (`display.name`), senão o rótulo de hoje, senão o
 * `name` que veio junto, senão o código como veio.
 */
export function planName(
  code: string,
  source?: { display?: { name: string } | null; name?: string | null } | null,
): string {
  if (source?.display?.name) return source.display.name;
  if (Object.prototype.hasOwnProperty.call(PLAN_LABEL, code)) return PLAN_LABEL[code];
  return source?.name || code;
}

/** Ordem das ofertas: Grátis, depois os Premium pela cota. Código desconhecido = `null`. */
function offerRank(code: string): number | null {
  if (code === "FREE") return 0;
  const quota = /^PREMIUM_(\d+)$/.exec(code)?.[1];
  return quota ? Number(quota) : null;
}

/** Só é subida quando os dois códigos são conhecidos; na dúvida, trata como descida. */
export function isUpgrade(from: string, to: string): boolean {
  const before = offerRank(from);
  const after = offerRank(to);
  return before !== null && after !== null && after > before;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const textSchema = z.string().min(1);

const OFFER_SCHEMAS = {
  priceTable: textSchema,
  priceTableLabel: textSchema,
  publicPlanCode: textSchema,
  display: planDisplaySchema,
} as const;

/**
 * Confere só os campos novos de uma linha ou de um detalhe de Assinaturas. O
 * que vier fora do formato sai (a tela fica como a de hoje). Resposta antiga
 * volta como o mesmo objeto.
 */
export function readOfferFields<T>(row: T): T {
  if (!isRecord(row)) return row;
  const bad: string[] = Object.entries(OFFER_SCHEMAS)
    .filter(([key, schema]) => row[key] !== undefined && !schema.safeParse(row[key]).success)
    .map(([key]) => key);
  const quota = row.quota;
  const badCycle =
    isRecord(quota) && quota.cycle !== undefined && !quotaCycleSchema.safeParse(quota.cycle).success;
  if (bad.length === 0 && !badCycle) return row;

  const clean: Record<string, unknown> = { ...row };
  for (const key of bad) delete clean[key];
  if (badCycle) {
    const rest = { ...(quota as Record<string, unknown>) };
    delete rest.cycle;
    clean.quota = rest;
  }
  return clean as T;
}
