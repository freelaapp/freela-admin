"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useSearchParams, useSelectedLayoutSegment } from "next/navigation";

import {
  filtersFromParams,
  filtersToQuery,
  isCasesUnavailable,
  withFilters,
} from "@/modules/admin/application/cases-presentation";
import { useCaseCounts, useCaseList } from "@/modules/admin/application/use-cases";
import type { CaseFilters } from "@/modules/admin/infrastructure/cases-api";
import { useAnyAreaGuard } from "@/modules/auth/application/use-any-area-guard";
import { CASES_PERMISSIONS } from "@/modules/auth/domain/permissions";
import { cn } from "@/lib/utils";

import { CasesPane } from "./_components/cases-pane";
import { CasesSkeleton, CasesUnavailable } from "./_components/case-states";
import { NoteDraftsProvider } from "./_components/note-drafts";
import { useTabTitle } from "./_components/use-tab-title";

// No iPhone a barra do Safari cobre o fim da página: a folga fica dentro de cada coluna.
const PANE =
  "absolute inset-0 overflow-y-auto overscroll-contain pb-[calc(100vh-100dvh+env(safe-area-inset-bottom))] xl:static xl:min-h-0";

/**
 * Central de casos. A lista mora aqui, e não na página, para não recarregar nem perder a rolagem e
 * a busca quando um caso abre. Abaixo de 1280 px aparece uma coluna por vez; `invisible` (e não
 * `hidden`) mantém a rolagem e ainda tira os botões do teclado e do leitor de tela.
 */
export default function CasesLayout({ children }: { children: React.ReactNode }) {
  // Os filtros vêm do endereço: `useSearchParams` pede Suspense no App Router.
  return (
    <NoteDraftsProvider>
      <Suspense fallback={<CasesSkeleton />}>
        <CasesScreen>{children}</CasesScreen>
      </Suspense>
    </NoteDraftsProvider>
  );
}

function CasesScreen({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const openId = useSelectedLayoutSegment();
  const { isChecking, allowed } = useAnyAreaGuard(CASES_PERMISSIONS);
  const filters = useMemo(() => filtersFromParams(searchParams), [searchParams]);
  useTabTitle("Casos");

  // A busca fica só na memória: nunca no endereço.
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const text = search.trim();
    const next = text.length >= 2 ? text : "";
    if (!next) {
      setQ("");
      return;
    }
    const timer = setTimeout(() => setQ(next), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // "Ver os casos desta empresa", dentro do caso: uma busca aberta esconderia o filtro.
  useEffect(() => {
    if (filters.companyUserId) setSearch("");
  }, [filters.companyUserId]);

  const enabled = !isChecking && allowed;
  const menu = useCaseCounts(enabled);
  const list = useCaseList(filters, q, enabled);

  if (isChecking) return <CasesSkeleton />;
  if (!allowed) return null;
  if (isCasesUnavailable(list.error) || (!list.data && isCasesUnavailable(menu.error))) {
    return <CasesUnavailable />;
  }

  // Pelo histórico, e não pelo roteador: ele busca a página no servidor, e sem internet o filtro
  // não trocava nem dizia por quê. O Next acompanha o endereço do mesmo jeito.
  const change = (next: Partial<CaseFilters>) =>
    window.history.replaceState(
      null,
      "",
      `${pathname}${filtersToQuery(withFilters(filters, next))}`,
    );

  return (
    <div className="absolute inset-0 overflow-hidden bg-white xl:grid xl:grid-cols-[380px_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)] print:static">
      <section
        aria-label="Lista de casos"
        className={cn(PANE, "xl:border-r xl:border-[#e5e5e5]", openId && "invisible xl:visible")}
      >
        <CasesPane
          filters={filters}
          search={search}
          q={q}
          list={list}
          openId={openId}
          onChange={change}
          onSearch={setSearch}
        />
      </section>
      <section
        id="caso-aberto"
        tabIndex={-1}
        aria-label="Caso aberto"
        className={cn(PANE, !openId && "invisible xl:visible")}
      >
        {children}
      </section>
    </div>
  );
}
