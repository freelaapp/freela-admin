"use client";

import { useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { idFromSearch } from "@/modules/admin/application/cases-presentation";
import { useContestations } from "@/modules/admin/application/use-vacancy-contestations";
import {
  CONTESTATION_DISABLED_TEXT,
  CONTESTATION_EMPTY,
  CONTESTATION_TABS,
  contestationStatusLabel,
  contestationTitle,
  dateTimeBr,
  isFeatureDisabled,
} from "@/modules/admin/application/decisoes-presentation";
import type {
  ContestationFilter,
  ContestationItem,
} from "@/modules/admin/infrastructure/vacancy-contestations-api";
import { ContestationDialog } from "./_components/contestation-dialog";

/**
 * Contestações da empresa (B6, D1): o serviço que a empresa contestou em até 48 h depois do fim.
 * Contestar não muda o pagamento do freelancer; o suporte abre, assume e marca como resolvida
 * com uma nota. Com a chave da API desligada (404 `FEATURE_DISABLED`), avisa em vez de dar erro.
 */
export default function ContestacoesPage() {
  const { isChecking, allowed } = useAreaGuard("JOBS");
  const [filter, setFilter] = useState<ContestationFilter>("open");
  const [selected, setSelected] = useState<ContestationItem | null>(null);
  const list = useContestations(filter, allowed);

  // `?contestacao=<id>` (Central de casos): abre a janela dela, uma vez. Sem o parâmetro, nada muda.
  const [wanted, setWanted] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  useEffect(() => setWanted(idFromSearch(window.location.search, "contestacao")), []);
  useEffect(() => {
    if (!wanted || !list.data || list.isFetching) return;
    const found = list.data.find((item) => item.id === wanted);
    if (found) setSelected(found);
    else {
      // A API corta em 200: acima disso não dá para afirmar que foi fechada.
      setMissing(
        list.data.length >= 200
          ? "Esta contestação não está entre as que a lista mostra."
          : "Esta contestação já foi fechada.",
      );
    }
    setWanted(null);
  }, [wanted, list.data, list.isFetching]);

  if (isChecking || !allowed) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
      </div>
    );
  }

  const header = (
    <PageHeader
      title="Contestações da empresa"
      description="Serviços que a empresa contestou em até 48 horas depois do fim. O pagamento do freelancer não muda: o suporte confere e fecha com uma nota."
      action={
        <Button
          variant="outline"
          size="sm"
          onClick={() => list.refetch()}
          disabled={list.isFetching}
        >
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${list.isFetching ? "animate-spin" : ""}`} />
          Atualizar
        </Button>
      }
    />
  );

  if (list.isError && isFeatureDisabled(list.error)) {
    return (
      <div>
        {header}
        <p className="rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#737373]">
          {CONTESTATION_DISABLED_TEXT}
        </p>
      </div>
    );
  }

  const items = list.data ?? [];

  return (
    <div>
      {header}
      <div
        className="mb-4 inline-flex rounded-md border border-[#e5e5e5] bg-white p-0.5"
        role="tablist"
      >
        {CONTESTATION_TABS.map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={filter === value}
            onClick={() => {
              setWanted(null);
              setMissing(null);
              setFilter(value);
            }}
            className={`rounded px-3 py-1 text-xs font-semibold transition-colors ${
              filter === value ? "bg-[#1d1d1b] text-white" : "text-[#737373] hover:text-[#1d1d1b]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {missing && (
        <p
          role="status"
          className="mb-4 rounded-lg border border-[#eca826]/50 bg-[#fffaf0] p-3 text-sm text-[#1d1d1b]"
        >
          {missing}
        </p>
      )}

      {list.isLoading && <Skeleton className="h-24 w-full" />}
      {list.isError && !list.isLoading && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Não foi possível carregar as contestações. Tente atualizar.
        </p>
      )}
      {list.data && items.length === 0 && (
        <p className="rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#737373]">
          {CONTESTATION_EMPTY[filter]}
        </p>
      )}

      {items.length > 0 && (
        <>
          <p className="mb-2 text-xs text-[#737373]" data-testid="contestation-count">
            {`${items.length} ${items.length === 1 ? "contestação" : "contestações"} em "${
              CONTESTATION_TABS.find(([v]) => v === filter)?.[1]
            }", da mais antiga para a mais nova.`}
          </p>
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2 rounded-lg border border-[#e5e5e5] bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#1d1d1b]">
                    {contestationTitle(item)}
                  </p>
                  <p className="text-xs text-[#737373]">
                    {`${item.reasonLabel} · contestou em ${dateTimeBr(item.createdAt)}`}
                  </p>
                  <p className="text-xs text-[#737373]">
                    {contestationStatusLabel(item.status)}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setSelected(item)}>
                  Abrir
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}

      {selected && (
        <ContestationDialog item={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
