"use client";

import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { useSupportRequests } from "@/modules/admin/application/use-support-requests";
import { updatedAgoLabel } from "@/modules/admin/application/support-queue-presentation";
import {
  SUPPORT_REQUEST_FILTERS,
  SUPPORT_REQUESTS_LIST_LIMIT,
  isSupportRequestsDisabled,
  supportRequestEmptyLabel,
  supportRequestTabLabel,
} from "@/modules/admin/application/support-requests-presentation";
import type {
  SupportRequestFilter,
  SupportRequestList,
} from "@/modules/admin/infrastructure/support-requests-api";
import { SupportRequestCard } from "./_components/support-request-card";
import { useNow } from "./_components/use-now";

/** "Atualizado há 12 s": relógio próprio, para não redesenhar os cartões a cada 5 s. */
function UpdatedAgo({ updatedAt }: { updatedAt: number }) {
  const now = useNow(5_000);
  const label = updatedAgoLabel(updatedAt, now);
  if (!label) return null;
  return (
    <span className="text-xs text-[#737373]" data-testid="support-requests-updated-ago">
      {label}
    </span>
  );
}

/**
 * Solicitações (cartão 410d1ab9, fatia 1): os pedidos de ajuda que os freelancers abrem pelo site,
 * em três abas (Abertas, Respondidas e Encerradas) com contadores. Em "Abertas", quem espera há
 * mais tempo fica em cima. A lista se atualiza sozinha a cada 30 s e na volta para a aba do
 * navegador. Tela própria, fora da página da Fila: tem rota, consulta e chave próprias. Com a chave
 * da API desligada (404 `FEATURE_DISABLED`), avisa que as solicitações ainda não estão ligadas, sem
 * tela de erro.
 */
export default function SolicitacoesPage() {
  const { isChecking, allowed } = useAreaGuard("JOBS");
  const [filter, setFilter] = useState<SupportRequestFilter>("open");
  const requests = useSupportRequests(filter, allowed);
  const now = useNow(30_000);
  // Os contadores valem para as três abas: ao trocar de aba, enquanto a lista dela carrega, ficam os
  // últimos que chegaram (sem isso os números somem e voltam a cada troca).
  const [lastCounts, setLastCounts] = useState<SupportRequestList["counts"]>();
  const latestCounts = requests.data?.counts;
  if (latestCounts && latestCounts !== lastCounts) setLastCounts(latestCounts);
  const counts = latestCounts ?? lastCounts;

  if (isChecking || !allowed) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
      </div>
    );
  }

  const header = (
    <PageHeader
      title="Solicitações"
      description="Pedidos de ajuda que os freelancers abrem pelo site. Em Abertas, quem espera há mais tempo fica em cima."
      action={
        <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
          <UpdatedAgo updatedAt={requests.dataUpdatedAt} />
          <Button
            variant="outline"
            size="sm"
            onClick={() => requests.refetch()}
            disabled={requests.isFetching}
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${requests.isFetching ? "animate-spin" : ""}`}
            />
            Atualizar
          </Button>
        </div>
      }
    />
  );

  if (requests.isError && isSupportRequestsDisabled(requests.error)) {
    return (
      <div>
        <PageHeader
          title="Solicitações"
          description="Pedidos de ajuda que os freelancers abrem pelo site."
        />
        <p
          data-testid="support-requests-disabled"
          className="rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#737373]"
        >
          As solicitações ainda não estão ligadas.
        </p>
      </div>
    );
  }

  const data = requests.data;
  const items = data?.items ?? [];

  return (
    <div>
      {header}

      <div
        className="mb-4 inline-flex max-w-full flex-wrap rounded-md border border-[#e5e5e5] bg-white p-0.5"
        role="tablist"
        aria-label="Situação das solicitações"
      >
        {SUPPORT_REQUEST_FILTERS.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={filter === value}
            onClick={() => setFilter(value)}
            className={`min-h-9 rounded px-3 py-1 text-xs font-semibold transition-colors ${
              filter === value
                ? "bg-[#1d1d1b] text-white"
                : "text-[#737373] hover:text-[#1d1d1b]"
            }`}
          >
            {supportRequestTabLabel(value, counts)}
          </button>
        ))}
      </div>

      {data && items.length >= SUPPORT_REQUESTS_LIST_LIMIT && (
        <p className="mb-4 rounded-lg border border-[#eca826]/50 bg-[#fffaf0] p-3 text-sm text-[#1d1d1b]">
          A lista mostra só as {SUPPORT_REQUESTS_LIST_LIMIT} primeiras solicitações desta aba. O
          contador da aba conta todas.
        </p>
      )}

      {requests.isLoading && (
        <div
          className="grid gap-3"
          aria-label="Carregando as solicitações"
          aria-busy="true"
        >
          {[0, 1, 2].map((i) => (
            <Skeleton
              key={i}
              className="h-24 w-full"
              data-testid="support-request-skeleton"
            />
          ))}
        </div>
      )}

      {requests.isError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <p>
            Não foi possível carregar as solicitações. Confira a conexão e
            toque em Tentar de novo.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => requests.refetch()}
          >
            Tentar de novo
          </Button>
        </div>
      )}

      {data && items.length === 0 && (
        <p className="rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#737373]">
          {supportRequestEmptyLabel(filter)}
        </p>
      )}

      {data && items.length > 0 && (
        <div className="grid gap-3">
          {items.map((item) => (
            <SupportRequestCard key={item.id} item={item} now={now} />
          ))}
        </div>
      )}
    </div>
  );
}
