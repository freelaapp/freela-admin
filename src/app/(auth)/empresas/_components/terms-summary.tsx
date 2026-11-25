"use client";

import { useQuery } from "@tanstack/react-query";
import { getContractorTermsSummary } from "@/modules/admin/infrastructure/contractor-terms-api";
import { termsSummaryText } from "@/modules/admin/application/contractor-terms-presentation";

/**
 * Resumo do aceite dos termos no topo da lista de Empresas (risco trabalhista F4, 6.2; A8): a conta e a
 * fonte (regra do dono). Com a chave desligada (404), sem versão publicada ou com a versão ilegível
 * (503), ou enquanto carrega, nada aparece.
 */
export function ContractorTermsSummaryLine() {
  const summary = useQuery({
    queryKey: ["admin", "contractor-terms", "summary"],
    queryFn: getContractorTermsSummary,
    retry: false,
    staleTime: 60_000,
  });
  const data = summary.data;
  const text = data ? termsSummaryText(data) : null;
  if (!data || !text) return null;
  return (
    <div className="mb-3 rounded-lg border border-[#e5e5e5] bg-white p-3 text-sm" data-testid="terms-summary">
      <p className="text-[#1d1d1b]">{text}</p>
      {data.calc && <p className="mt-1 text-xs text-[#737373]">{data.calc}</p>}
      {data.version?.legalReviewPending && (
        <p className="mt-1 text-xs font-semibold text-amber-800">Texto em revisão pelo jurídico</p>
      )}
    </div>
  );
}
