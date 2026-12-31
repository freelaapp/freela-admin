/**
 * Planos novos (contrato 02, 1.6): as 4 rotas novas do Admin, em
 * `/v1/admin/subscriptions`.
 *
 * API sem a rota responde 404 (`offers` e `fees-to-review` caem no `:storeId` e
 * voltam "Loja não encontrada."): a leitura devolve `null` e a tela segue como
 * hoje. Outro erro (403, 500) sobe: não é "não há nada".
 *
 * Só os campos que o contrato nomeia são lidos como obrigatórios.
 */
import axios from "axios";
import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { planDisplaySchema } from "../domain/plan-display";
import type { ApiError } from "./api-error";

const offersApi = createAuthedClient("/v1/admin/subscriptions");

const optionalText = z.string().nullable().optional().catch(undefined);
const optionalNumber = z.number().nullable().optional().catch(undefined);

const offerSchema = z.object({
  code: z.string(),
  name: z.string(),
  monthlyPriceInCents: optionalNumber,
  display: planDisplaySchema.optional().catch(undefined),
});

const offersSchema = z.object({ novaActive: z.boolean(), offers: z.array(offerSchema) });

const offerChangeSchema = z.object({
  createdAt: z.string(),
  /** `UPGRADE`, `DOWNGRADE`, `RENEWAL`, `LAPSED` ou `ADMIN`. */
  source: z.string(),
  fromName: optionalText,
  toName: optionalText,
  fromPlanCode: optionalText,
  toPlanCode: optionalText,
  reason: optionalText,
  actorEmail: optionalText,
});

const feeToReviewSchema = z.object({
  vacancyId: z.string(),
  /** `FROZEN`, `NO_OUTCOME` ou `TO_RETURN`. */
  reviewReason: z.string(),
  storeId: optionalText,
  storeName: optionalText,
  title: optionalText,
  serviceDate: optionalText,
  state: optionalText,
  label: optionalText,
  amountInCents: optionalNumber,
  note: optionalText,
});

export type AdminOffer = z.infer<typeof offerSchema>;
export type AdminOffers = z.infer<typeof offersSchema>;
export type AdminOfferChange = z.infer<typeof offerChangeSchema>;
export type FeeToReview = z.infer<typeof feeToReviewSchema>;
/** `unreadable` = itens fora do formato: a tela avisa, para nenhum sumir calado. */
export interface FeesToReview {
  items: FeeToReview[];
  unreadable: number;
}

async function readOrNull(path: string): Promise<unknown> {
  try {
    const res = await offersApi.get(path);
    return res.data?.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

function readList<T extends z.ZodTypeAny>(data: unknown, item: T) {
  if (!Array.isArray(data)) return null;
  const items = data.flatMap((value) => {
    const parsed = item.safeParse(value);
    return parsed.success ? [parsed.data as z.infer<T>] : [];
  });
  return { items, unreadable: data.length - items.length };
}

/** `null` = indisponível: sem coluna, sem filtro e sem seletor de oferta. */
export async function getOffers(): Promise<AdminOffers | null> {
  const parsed = offersSchema.safeParse(await readOrNull("/offers"));
  return parsed.success ? parsed.data : null;
}

/** Histórico de trocas de oferta da loja. `null` = indisponível. */
export async function getOfferChanges(storeId: string): Promise<AdminOfferChange[] | null> {
  const data = await readOrNull(`/${encodeURIComponent(storeId)}/offer-changes`);
  return readList(data, offerChangeSchema)?.items ?? null;
}

/** Taxas que alguém precisa olhar. `null` = indisponível. */
export async function listFeesToReview(): Promise<FeesToReview | null> {
  return readList(await readOrNull("/fees-to-review"), feeToReviewSchema);
}

/** Devolve a taxa da vaga. Pede a permissão `FINANCE` e o motivo. */
export async function returnFee(vacancyId: string, reason: string): Promise<void> {
  await offersApi.post(`/fees/${encodeURIComponent(vacancyId)}/return`, { reason });
}

/** Texto do erro de `returnFee`. Sem resposta clara, nunca diz que devolveu nem que não. */
export function returnFeeErrorMessage(
  error: Pick<ApiError, "status" | "code" | "message">,
): string {
  if (error.status === 403) return "Só quem tem a permissão Financeiro devolve a taxa.";
  if (error.status === 404 && error.message?.startsWith("Cannot ")) {
    return "A devolução ainda não está disponível. Nada foi devolvido.";
  }
  if (error.status !== null && error.status < 500 && error.message) return error.message;
  return "Não conseguimos confirmar a devolução. Confira a lista antes de tentar de novo.";
}
