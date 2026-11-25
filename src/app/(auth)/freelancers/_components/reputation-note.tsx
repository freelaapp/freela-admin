"use client";

import { useQuery } from "@tanstack/react-query";
import { getProviderReputation } from "@/modules/admin/infrastructure/reputation-api";

/** Risco trabalhista F4 (A2; `ux-f3-f4.md` §4.4): a frase ao lado da nota, só com `faultOnly`. */
export const FAULT_ONLY_NOTE = "Nota sem os descontos que não são falta (−4, −3, −2 e −10)";

/**
 * Sem data: a API não sabe quando a chave ligou (o "desde {01/12}" do `ux` não entra). Carregando,
 * com erro ou com a chave desligada: nada aparece.
 */
export function ProviderReputationNote({ providerGlobalId }: { providerGlobalId: string | null | undefined }) {
  const reputation = useQuery({
    queryKey: ["admin", "provider-reputation", providerGlobalId ?? ""],
    queryFn: () => getProviderReputation(providerGlobalId as string),
    enabled: !!providerGlobalId,
    retry: false,
    staleTime: 60_000,
  });
  if (reputation.data?.faultOnly !== true) return null;
  return <span className="text-xs text-[#737373]">{FAULT_ONLY_NOTE}</span>;
}
