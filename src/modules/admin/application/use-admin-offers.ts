"use client";

/**
 * Planos novos (contrato 02): as leituras das rotas novas do Admin. `null` =
 * API sem a rota, e a tela segue como hoje. Erro aqui nunca vira aviso solto:
 * quem usa a tela de hoje não tem o que fazer com ele.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { apiErrorOf } from "../infrastructure/api-error";
import {
  getOfferChanges,
  getOffers,
  listFeesToReview,
  returnFee,
  returnFeeErrorMessage,
} from "../infrastructure/offers-api";

export const OFFERS_KEY = ["admin", "subscriptions", "offers"] as const;

const SUBSCRIPTIONS_KEY = ["admin", "subscriptions"] as const;
export const FEES_KEY = [...SUBSCRIPTIONS_KEY, "fees-to-review"] as const;

export function useOffers() {
  return useQuery({
    queryKey: OFFERS_KEY,
    queryFn: getOffers,
    retry: false,
    staleTime: 5 * 60_000,
  });
}

/**
 * Debaixo da chave do detalhe da loja: trocar o plano na tela já relê o
 * histórico junto.
 */
export function useOfferChanges(storeId: string) {
  return useQuery({
    queryKey: [...SUBSCRIPTIONS_KEY, storeId, "offer-changes"],
    queryFn: () => getOfferChanges(storeId),
    retry: false,
  });
}

export function useFeesToReview(enabled = true) {
  return useQuery({
    queryKey: FEES_KEY,
    queryFn: listFeesToReview,
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

/**
 * Devolver a taxa de uma vaga. Dando certo ou não, a lista e os contadores são
 * relidos: sem resposta clara, só a leitura diz o que aconteceu.
 */
export function useReturnFee() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { vacancyId: string; reason: string }) =>
      returnFee(vars.vacancyId, vars.reason),
    onSuccess: () => {
      toast.success("Devolução de R$ 14,90 registrada.");
    },
    onError: (e) => {
      toast.error(returnFeeErrorMessage(apiErrorOf(e)));
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: SUBSCRIPTIONS_KEY });
    },
  });
}
