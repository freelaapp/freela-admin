"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Gift, Loader2, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNetworkList } from "@/modules/admin/application/use-admin-networks";
import { PLAN_LABEL } from "@/modules/admin/domain/assignable-plans";
import { formatCnpj, waiverBadgeLabel } from "@/modules/admin/domain/network-setup";
import type { PlanCode } from "@/modules/admin/infrastructure/subscriptions-api";
import type { NetworkListItem } from "@/modules/admin/infrastructure/networks-api";

const planLabel = (code: string) => PLAN_LABEL[code as PlanCode] ?? code;
const SEARCH_DEBOUNCE_MS = 350;

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Redes cadastradas: um cartão por rede (dono, plano, nº de lojas, semana sem taxa) que expande e mostra as
 * lojas. O botão "Abrir rede" leva ao detalhe (`?org=`). Uma coluna no celular.
 */
export function NetworkList({ onOpenNetwork }: { onOpenNetwork: (organizationId: string) => void }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const term = useDebounced(search.trim(), SEARCH_DEBOUNCE_MS);
  const { data, isLoading, isError, isFetching, refetch } = useNetworkList({ search: term, page });

  // Nova busca volta para a primeira página.
  useEffect(() => setPage(1), [term]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section aria-labelledby="redes-cadastradas" className="mb-8">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="redes-cadastradas" className="text-lg font-semibold text-[#1d1d1b]">
          Redes cadastradas{data ? ` (${data.total})` : ""}
        </h2>
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <Input
            aria-label="Buscar rede"
            placeholder="Buscar rede ou loja pelo nome"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {isLoading ? (
        <p className="py-8 text-center text-neutral-500">
          <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
          Carregando as redes…
        </p>
      ) : isError ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Não foi possível carregar as redes.
          <Button size="sm" variant="outline" className="ml-3" onClick={() => refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : !data || data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#e5e5e5] py-8 text-center text-sm text-neutral-500">
          {term ? `Nenhuma rede encontrada para "${term}".` : "Nenhuma rede cadastrada ainda. Monte a primeira abaixo."}
        </p>
      ) : (
        <>
          <ul className={`grid grid-cols-1 gap-3 ${isFetching ? "opacity-70" : ""}`}>
            {data.items.map((network) => (
              <NetworkCard key={network.organizationId} network={network} onOpen={onOpenNetwork} />
            ))}
          </ul>
          {totalPages > 1 && (
            <div className="mt-3 flex items-center justify-between gap-2 text-sm text-neutral-600">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </Button>
              <span>
                Página {page} de {totalPages}
              </span>
              <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Próxima
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function NetworkCard({ network, onOpen }: { network: NetworkListItem; onOpen: (organizationId: string) => void }) {
  const [open, setOpen] = useState(false);
  const waiver = network.feeWaiver.active ? waiverBadgeLabel({ untilDate: network.feeWaiver.untilDate ?? "" }) : null;
  const hiddenStores = network.storeCount - network.stores.length;

  return (
    <li className="rounded-lg border border-[#e5e5e5] bg-white p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="truncate font-semibold text-[#1d1d1b]">{network.name}</p>
          <p className="truncate text-sm text-neutral-600">
            Dono: {network.owner.name ?? "—"}
            {network.owner.email ? ` · ${network.owner.email}` : ""}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge variant="outline">{planLabel(network.planCode)}</Badge>
            <Badge variant="muted">{network.storeCount} loja(s)</Badge>
            {waiver && (
              <Badge variant="success">
                <Gift className="mr-1 h-3 w-3" />
                {waiver}
              </Badge>
            )}
          </div>
        </div>
        <div className="flex gap-2 sm:flex-col">
          <Button size="sm" className="flex-1" onClick={() => onOpen(network.organizationId)}>
            Abrir rede
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <ChevronDown className="mr-1 h-4 w-4" /> : <ChevronRight className="mr-1 h-4 w-4" />}
            {open ? "Esconder lojas" : "Ver lojas"}
          </Button>
        </div>
      </div>

      {open && (
        <ul className="mt-3 divide-y divide-[#f0f0f0] border-t border-[#f0f0f0]">
          {network.stores.map((store) => (
            <li key={store.storeId} className="flex flex-col gap-0.5 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span className="min-w-0 truncate font-medium text-[#1d1d1b]">
                {store.name}
                {store.isMatriz && <span className="ml-2 text-xs font-normal text-neutral-500">matriz</span>}
                {!store.isActive && <span className="ml-2 text-xs font-normal text-red-600">inativa</span>}
              </span>
              <span className="text-neutral-600">
                {[store.city && store.uf ? `${store.city}/${store.uf}` : (store.city ?? store.uf), formatCnpj(store.cnpj)]
                  .filter((part) => part && part !== "—")
                  .join(" · ") || "—"}
              </span>
            </li>
          ))}
          {hiddenStores > 0 && (
            <li className="py-2 text-xs text-neutral-500">
              + {hiddenStores} loja(s) no detalhe da rede.
            </li>
          )}
        </ul>
      )}
    </li>
  );
}
