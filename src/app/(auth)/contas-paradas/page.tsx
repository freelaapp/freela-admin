"use client";

import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { ServerListFooter } from "@/components/shared/server-data-table";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnyAreaGuard } from "@/modules/auth/application/use-area-guard";
import { useInactiveAccounts } from "@/modules/admin/application/use-inactive-accounts";
import {
  INACTIVE_APPLY_REFUSED_TEXT,
  INACTIVE_EMPTY,
  INACTIVE_LIST_LIMIT,
  INACTIVE_TABS,
  dateBr,
  inactiveCountText,
  inactiveModeText,
  inactiveStatusLabel,
  inactiveTotalFor,
  inactiveWhyText,
} from "@/modules/admin/application/decisoes-presentation";
import type { InactiveAccountsFilter } from "@/modules/admin/infrastructure/inactive-accounts-api";
import type { ListNoun } from "@/modules/shared/domain/server-list-texts";

const NOUN: ListNoun = { one: "conta", many: "contas", gender: "f", the: "as contas" };

/**
 * Contas paradas há 12 meses (B6, D3): quem seria anonimizado, por quê e a última atividade.
 * SÓ LEITURA: não há botão de aplicar. A anonimização roda na rotina diária da API e só com
 * `INACTIVE_ACCOUNT_ANONYMIZATION_MODE=APPLY`; em `REPORT` esta lista é tudo o que existe.
 */
export default function ContasParadasPage() {
  const { isChecking, allowed } = useAnyAreaGuard(["USERS", "FREELANCERS", "COMPANIES"]);
  const [filter, setFilter] = useState<InactiveAccountsFilter>("open");
  const list = useInactiveAccounts(filter, allowed);

  if (isChecking || !allowed) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
      </div>
    );
  }

  const mode = list.first?.mode;
  const items = list.rows;
  const total = inactiveTotalFor(filter, list.first?.totals);
  const tabLabel = INACTIVE_TABS.find(([v]) => v === filter)?.[1] ?? "";

  return (
    <div>
      <PageHeader
        title="Contas paradas"
        description="Contas sem nenhum uso há 12 meses ou mais, candidatas à anonimização do perfil (nome, contatos, foto e endereço). Os registros de contratação, contrato, pagamento e fiscal nunca são apagados."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={list.refetch}
            disabled={list.isFetching}
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${list.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        }
      />

      {mode && (
        <p
          role="status"
          className="mb-4 rounded-lg border border-[#e5e5e5] bg-[#f7f7f7] p-3 text-sm text-[#1d1d1b]"
          data-testid="inactive-mode"
        >
          {inactiveModeText(mode)}
        </p>
      )}

      {list.first?.applyRefused && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          data-testid="inactive-apply-refused"
        >
          {INACTIVE_APPLY_REFUSED_TEXT}
        </p>
      )}

      <div className="mb-4 inline-flex flex-wrap rounded-md border border-[#e5e5e5] bg-white p-0.5" role="tablist">
        {INACTIVE_TABS.map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={filter === value}
            onClick={() => setFilter(value)}
            className={`rounded px-3 py-1 text-xs font-semibold transition-colors ${
              filter === value ? "bg-[#1d1d1b] text-white" : "text-[#737373] hover:text-[#1d1d1b]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {list.isLoading && <Skeleton className="h-24 w-full" />}
      {list.isError && !list.isLoading && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Não foi possível carregar a lista. Tente atualizar.
        </p>
      )}
      {list.first && mode !== "OFF" && items.length === 0 && (
        <p className="rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#737373]">
          {INACTIVE_EMPTY[filter]}
        </p>
      )}

      {items.length > 0 && (
        <>
          <p className="mb-2 text-xs text-[#737373]" data-testid="inactive-count">
            {inactiveCountText(list.total?.value ?? items.length, tabLabel)}
          </p>
          {/* Só a API antiga corta sem dizer: com página, o rodapé mostra o que falta. */}
          {!list.paged && items.length >= INACTIVE_LIST_LIMIT && (
            <p className="mb-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {total !== null && total > items.length
                ? `A lista mostra ${items.length} de ${total} contas (as de uso mais antigo primeiro).`
                : `A lista veio cortada em ${INACTIVE_LIST_LIMIT} contas (as de uso mais antigo primeiro): podem existir mais contas paradas do que as mostradas.`}
            </p>
          )}
          <div ref={list.listRef}>
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.userId}
                data-row-id={item.userId}
                tabIndex={-1}
                className="rounded-lg border border-[#e5e5e5] bg-white p-3"
              >
                <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                  <p className="truncate text-sm font-semibold text-[#1d1d1b]">
                    {item.name ?? "Perfil anonimizado"}
                    {item.email ? (
                      <span className="ml-2 font-normal text-[#737373]">{item.email}</span>
                    ) : null}
                  </p>
                  <p className="text-xs font-semibold text-[#8a5300]">
                    {inactiveStatusLabel(item.status)}
                  </p>
                </div>
                <p className="mt-1 text-xs text-[#737373]">{inactiveWhyText(item)}</p>
                <p className="mt-1 text-xs text-[#737373]">
                  {`Última atividade: ${dateBr(item.lastActivityAt)}. Entrou na lista em ${dateBr(item.firstFlaggedAt)}.`}
                  {item.hasEmail ? "" : " Sem e-mail, não dá para avisar."}
                </p>
              </li>
            ))}
          </ul>
          </div>
          {list.paged && (
            <div className="mt-3 rounded-lg border border-[#e5e5e5] bg-white [&>div]:border-t-0">
              <ServerListFooter
                shown={items.length}
                total={list.total?.value ?? null}
                approx={list.total?.approx}
                countedAt={list.countedAt}
                noun={NOUN}
                hasMore={list.hasMore}
                isLoadingMore={list.isLoadingMore}
                moreFailed={list.moreFailed}
                onLoadMore={list.loadMore}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
