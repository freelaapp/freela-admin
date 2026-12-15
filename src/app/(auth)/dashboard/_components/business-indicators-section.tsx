"use client";

import { useState } from "react";
import { DollarSign, Loader2 } from "lucide-react";
import { KpiCard } from "@/components/shared/kpi-card";
import { useDashboardIndicators } from "@/modules/admin/application/use-admin-dashboard";
import {
  buildBillingCards,
  buildBusinessCards,
  businessIndicatorsSubtitle,
} from "@/modules/admin/application/dashboard-business-presentation";
import {
  DashboardUnavailableError,
  type AdminDashboardParams,
} from "@/modules/admin/infrastructure/dashboard-api";
import { TicketByContractorDialog } from "./ticket-by-contractor-dialog";

/**
 * Indicadores principais (pedido do Diego, 25/11/2026): ticket médio, contratação média ao lado da
 * receita média por contratante, conversão, recorrência, margem bruta e concluídas sobre válidas.
 * Segue a barra de período, pela data do serviço. Desde 02/12/2026 a API conta só as vagas cujo
 * serviço já começou; o subtítulo diz isso quando a API manda o bloco `cutoff`. A lista de vagas
 * do card "concluídas sobre válidas" abre pela mesma tela dos outros cards (`onOpenList`), com a
 * frase do card (`listNote`) no topo.
 *
 * Desde 15/12/2026 a primeira linha é o dinheiro do período: o faturamento (só serviço concluído, a
 * regra do Gestão de Time) e, separado, o que foi pago e ainda não é faturamento.
 */
export function BusinessIndicatorsSection({
  params,
  onOpenList,
}: {
  params: AdminDashboardParams;
  onOpenList: (group: string, title: string, note?: string) => void;
}) {
  const { data, isLoading, isError, error } = useDashboardIndicators(params);
  const [tickets, setTickets] = useState(false);
  const billingCards = data ? buildBillingCards(data) : [];

  return (
    <section aria-labelledby="indicadores-principais" className="mb-6">
      <h2 id="indicadores-principais" className="mb-1 text-base font-semibold text-[#1d1d1b]">
        Indicadores principais
      </h2>
      <p className="mb-3 text-xs text-[#737373]">{businessIndicatorsSubtitle(data)}</p>
      {isLoading && !data ? (
        <div className="flex h-24 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
        </div>
      ) : error instanceof DashboardUnavailableError ? (
        <p className="rounded-lg bg-[#f7f7f7] p-3 text-sm text-[#737373]">
          Os indicadores principais chegam quando a API for atualizada.
        </p>
      ) : isError || !data ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          Não foi possível carregar os indicadores principais. A tela tenta de novo sozinha.
        </p>
      ) : (
        <>
          {billingCards.length > 0 && (
            <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              {billingCards.map((card) => (
                <KpiCard
                  key={card.id}
                  title={card.title}
                  value={card.value}
                  icon={DollarSign}
                  caption={card.caption}
                  meta={card.meta}
                  metaColor={card.metaColor}
                  details={card.details}
                />
              ))}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {buildBusinessCards(data).map((card) => (
              <KpiCard
                key={card.id}
                title={card.title}
                value={card.value}
                icon={DollarSign}
                caption={card.caption}
                meta={card.meta}
                metaColor={card.metaColor}
                details={card.details}
                onOpen={
                  card.opens === "tickets"
                    ? () => setTickets(true)
                    : card.listGroup
                      ? () => onOpenList(card.listGroup as string, card.title, card.listNote)
                      : undefined
                }
                openLabel={card.opens === "tickets" ? "Ver o ticket por contratante" : undefined}
              />
            ))}
          </div>
          {tickets && (
            <TicketByContractorDialog
              rows={data.ticketByContractor.rows}
              truncated={data.ticketByContractor.truncated}
              periodLabel={data.period.label}
              totalAverageCents={data.billing.current.averageTicketCents}
              completedOnly={data.billing.notCompleted !== undefined}
              onClose={() => setTickets(false)}
            />
          )}
        </>
      )}
    </section>
  );
}
