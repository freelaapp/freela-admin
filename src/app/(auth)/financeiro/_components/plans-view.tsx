"use client";

import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useOffers } from "@/modules/admin/application/use-admin-offers";
import { formatBrl } from "@/modules/admin/application/invoice-presentation";
import { planName, type PlanDisplay } from "@/modules/admin/domain/plan-display";
import { getPlansFinance } from "@/modules/admin/infrastructure/plans-finance-api";
import { formatInstantDate } from "@/lib/date.utils";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<string, string> = { UPGRADE: "troca de plano", RENEWAL: "mensalidade" };

function Card({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-[#e5e5e5] bg-white p-4">
      <p className="text-xs font-medium text-[#737373]">{title}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-[#1d1d1b]">{value}</p>
      <p className="mt-2 text-xs leading-relaxed text-[#737373]">{note}</p>
    </div>
  );
}

/**
 * "Com preços combinados. Pela tabela seria R$ X." quando a soma pela tabela de
 * planos é outra (08-preco-combinado.md, 8.1.6). Sem o campo (API anterior) ou
 * igual: nada.
 */
function contractedCatalogNote(contracted: {
  amountInCents: number;
  catalogAmountInCents?: number;
}): string {
  const catalog = contracted.catalogAmountInCents;
  if (typeof catalog !== "number" || catalog === contracted.amountInCents) return "";
  return ` Com preços combinados. Pela tabela seria ${formatBrl(catalog)}.`;
}

function dayLabel(iso: string) {
  return formatInstantDate(iso);
}

function situation(u: { expired: boolean; expiringSoon: boolean; daysLeft: number; status: string }) {
  if (u.status === "PAST_DUE") return { text: "Em atraso", cls: "bg-red-500/10 text-red-600" };
  if (u.expired) return { text: `Venceu há ${Math.abs(u.daysLeft)} d`, cls: "bg-red-500/10 text-red-600" };
  if (u.expiringSoon) return { text: `Vence em ${u.daysLeft} d`, cls: "bg-[#eca826]/10 text-[#b97d0a]" };
  return { text: `Vence em ${u.daysLeft} d`, cls: "bg-green-500/10 text-green-600" };
}

/** Aba "Planos de assinatura" do Financeiro (Diego, 26/11/2026). Período = o mesmo da página. */
export function PlansView({ range }: { range: { from: string; to: string } }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "finance", "plans", range],
    queryFn: () => getPlansFinance(range),
    placeholderData: keepPreviousData,
    staleTime: 15000,
  });
  // Sem linha de oferta, a API pode estar juntando o Premium antigo e os novos: aí não
  // há um preço só. Com uma linha por Premium novo, a do antigo mostra o preço dele.
  const novaActive = useOffers().data?.novaActive === true;

  if (isLoading && !data) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-[#737373]" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Não foi possível carregar os planos de assinatura.{" "}
        <button type="button" className="font-semibold underline" onClick={() => refetch()}>
          Tentar de novo
        </button>
      </div>
    );
  }

  const hasOfferRows = data.storesByPlan.some((p) => p.display);

  // Nome do plano: o da oferta; nos planos de hoje, o rótulo do admin ("Premium" mesmo
  // com a API antiga). Linha sem nome usa o da tabela "Lojas em cada plano".
  const planLabel = (code: string, row?: { planName?: string; display?: PlanDisplay }) => {
    const known = data.storesByPlan.find((p) => p.planCode === code);
    return planName(code, {
      display: row?.display,
      name: row?.planName ?? known?.planName,
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          title="Recebido no período"
          value={formatBrl(data.received.amountInCents)}
          note={`${data.received.count} pagamento(s) de plano por Pix. ${data.formulas.received}`}
        />
        <Card
          title="Mensalidade contratada"
          value={formatBrl(data.contracted.amountInCents)}
          note={`${data.contracted.stores} loja(s) ativa(s) em plano pago.${contractedCatalogNote(data.contracted)} ${data.formulas.contracted}`}
        />
        <Card
          title="Vencem em até 7 dias"
          value={String(data.expiringSoonCount)}
          note="Planos pagos cujo ciclo termina nos próximos 7 dias. Fonte: shared.subscriptions (fim do ciclo atual)."
        />
        <Card
          title="Ciclo vencido"
          value={String(data.expiredCount)}
          note="Planos pagos cujo ciclo já terminou e ainda não renovou nem caiu para o Grátis."
        />
      </div>

      {data.paidNotActivated && data.paidNotActivated.count > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-semibold">
            Pix de plano pago sem o plano ativado: {data.paidNotActivated.count} ({formatBrl(data.paidNotActivated.amountInCents)})
          </p>
          <p className="mt-1 text-xs">{data.formulas.paidNotActivated}</p>
          <ul className="mt-2 divide-y divide-red-100">
            {data.paidNotActivated.items.map((i) => (
              <li key={i.chargeId} className="flex justify-between gap-3 py-1.5">
                <span>
                  {i.storeName ?? i.storeId} · {planLabel(i.planCode, i)} ({i.status === "CANCELLED" ? "cobrança cancelada" : "cobrança vencida"})
                </span>
                <span className="tabular-nums">{formatBrl(i.amountInCents)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.received.byPlan.length > 0 && (
        <div className="rounded-xl border border-[#e5e5e5] bg-white p-4">
          <p className="text-sm font-semibold text-[#1d1d1b]">Recebido por plano</p>
          <ul className="mt-2 divide-y divide-[#f0f0f0] text-sm">
            {data.received.byPlan.map((r) => (
              <li key={`${r.planCode}-${r.kind}`} className="flex justify-between gap-3 py-2">
                <span>
                  {planLabel(r.planCode, r)} · {KIND_LABEL[r.kind] ?? r.kind} ({r.count})
                </span>
                <span className="tabular-nums">{formatBrl(r.amountInCents)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-xl border border-[#e5e5e5] bg-white p-4">
        <p className="text-sm font-semibold text-[#1d1d1b]">Lojas em cada plano</p>
        <p className="mt-1 text-xs text-[#737373]">{data.formulas.storesByPlan}</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-[#737373]">
              <tr>
                <th className="py-2 pr-3 font-medium">Plano</th>
                <th className="py-2 pr-3 font-medium">Preço/mês</th>
                <th className="py-2 pr-3 font-medium">Lojas</th>
                <th className="py-2 pr-3 font-medium">Ativas</th>
                <th className="py-2 pr-3 font-medium">Em atraso</th>
                <th className="py-2 font-medium">Suspensas/canceladas</th>
              </tr>
            </thead>
            <tbody>
              {data.storesByPlan.map((p) => (
                <tr key={p.planCode} className="border-t border-[#f0f0f0]">
                  <td className="py-2 pr-3 font-medium">{planLabel(p.planCode, p)}</td>
                  <td className="py-2 pr-3 tabular-nums">
                    {p.display?.priceLabel ??
                      (novaActive && !hasOfferRows && p.planCode === "ENTERPRISE"
                        ? "Vários preços (ver Assinaturas)"
                        : formatBrl(p.monthlyPriceInCents))}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{p.stores}</td>
                  <td className="py-2 pr-3 tabular-nums">{p.active}</td>
                  <td className="py-2 pr-3 tabular-nums">{p.pastDue}</td>
                  <td className="py-2 tabular-nums">{p.suspended + p.cancelled}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-xl border border-[#e5e5e5] bg-white p-4">
        <p className="text-sm font-semibold text-[#1d1d1b]">Vencimentos dos planos pagos</p>
        <p className="mt-1 text-xs text-[#737373]">{data.formulas.upcoming}</p>
        {data.upcoming.length === 0 ? (
          <p className="mt-3 text-sm text-[#737373]">Nenhuma loja em plano pago.</p>
        ) : (
          <div className="mt-3 max-h-[55vh] overflow-y-auto overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs text-[#737373]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Loja</th>
                  <th className="py-2 pr-3 font-medium">Plano</th>
                  <th className="py-2 pr-3 font-medium">Vence em</th>
                  <th className="py-2 pr-3 font-medium">Situação</th>
                  <th className="py-2 font-medium">Último pagamento (Pix)</th>
                </tr>
              </thead>
              <tbody>
                {data.upcoming.map((u) => {
                  const sit = situation(u);
                  return (
                    <tr key={u.subscriptionId} className="border-t border-[#f0f0f0]">
                      <td className="py-2 pr-3 font-medium">{u.storeName}</td>
                      <td className="py-2 pr-3">
                        {planLabel(u.planCode, u)}
                        {u.scheduledPlanCode ? ` → ${planLabel(u.scheduledPlanCode)}` : ""}
                        {u.cancelAtPeriodEnd ? " (cancela no fim)" : ""}
                        {u.courtesyUntil ? ` (cortesia até ${dayLabel(u.courtesyUntil)})` : ""}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">{dayLabel(u.currentPeriodEnd)}</td>
                      <td className="py-2 pr-3">
                        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", sit.cls)}>
                          {sit.text}
                        </span>
                      </td>
                      <td className="py-2 tabular-nums">
                        {u.lastPaidAt ? dayLabel(u.lastPaidAt) : "Sem Pix (fatura, cortesia ou admin)"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data.truncated && (
          <p className="mt-2 text-xs text-[#737373]">Lista limitada aos 300 primeiros vencimentos.</p>
        )}
      </div>
    </div>
  );
}
