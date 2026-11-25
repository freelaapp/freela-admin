"use client";

import Link from "next/link";

import { useAuth } from "@/modules/auth/application/use-auth";
import { useRotationReport } from "@/modules/admin/application/use-rotation";
import { freelancerLimitLine, mergeWindowItems, worstWindowOf } from "@/modules/admin/application/rotation-presentation";

/**
 * "Limite de turnos: no limite com 1 empresa · perto com 1" na ficha do freelancer (F3, A6), com o
 * atalho **Ver no rodízio** (a página Rodízio filtrada por esta pessoa). Só lê com a permissão de
 * Vagas (`JOBS`, a do relatório; a página de Freelancers pede `FREELANCERS`). Não aparece com a
 * chave desligada (404), sem permissão, com erro ou quando a pessoa não está perto de nada: a ficha
 * fica como era. A contagem sai dos itens dos relatórios das duas janelas (a conta é da API, o front só conta linhas); o atalho abre a janela com mais gente no limite.
 */
export function ProviderRotationSection({ providerGlobalId }: { providerGlobalId: string | null | undefined }) {
  const { hasPermission } = useAuth();
  const allowed = Boolean(providerGlobalId) && hasPermission("JOBS");
  // A API calcula o `status` só pela janela pedida; o bloqueio mais comum é o da janela curta
  // (2 em 7 dias), então a ficha lê as duas e fica com a pior situação de cada empresa.
  const base = { providerGlobalId: providerGlobalId ?? undefined, pageSize: 50 };
  const longReport = useRotationReport({ ...base, window: "LONG" }, allowed);
  const shortReport = useRotationReport({ ...base, window: "SHORT" }, allowed);
  if (!allowed || (!longReport.data && !shortReport.data)) return null;
  const longItems = longReport.data?.items ?? [];
  const shortItems = shortReport.data?.items ?? [];
  const line = freelancerLimitLine(mergeWindowItems(longItems, shortItems));
  if (!line) return null;
  const windowKind = worstWindowOf(longItems, shortItems);
  return (
    <div data-testid="provider-rotation" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-[#f7f7f7] px-3 py-2 text-xs text-[#1d1d1b]">
      <span>{line}</span>
      <Link
        href={`/rodizio?providerGlobalId=${encodeURIComponent(providerGlobalId as string)}${windowKind === "SHORT" ? "&window=SHORT" : ""}`}
        className="min-h-9 font-semibold underline underline-offset-2 sm:min-h-0"
      >
        Ver no rodízio
      </Link>
    </div>
  );
}
