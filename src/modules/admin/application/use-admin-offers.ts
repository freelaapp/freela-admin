"use client";

/**
 * Planos novos (contrato 02): as leituras das rotas novas do Admin. `null` =
 * API sem a rota, e a tela segue como hoje. Erro aqui nunca vira aviso solto:
 * quem usa a tela de hoje não tem o que fazer com ele.
 */
import { useQuery } from "@tanstack/react-query";

import { getOffers } from "../infrastructure/offers-api";

export const OFFERS_KEY = ["admin", "subscriptions", "offers"] as const;

export function useOffers() {
  return useQuery({
    queryKey: OFFERS_KEY,
    queryFn: getOffers,
    retry: false,
    staleTime: 5 * 60_000,
  });
}
