"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import {
  buildRankingReport,
  efficiencyText,
  noShowsText,
  periodMissing,
  placeText,
  RANKING_ORDERS,
  RANKING_SCOPE_TEXT,
  rankClients,
  rankingExplanations,
  rankingFileName,
  type RankedRow,
  type RankingOrder,
  unrankedNote,
} from "@/modules/admin/application/client-ranking-presentation";
import { periodText, reportMoney } from "@/modules/admin/application/client-report-presentation";
import { useClientRanking } from "@/modules/admin/application/use-client-report";
import type { ClientReportPeriodId } from "@/modules/admin/infrastructure/client-report-api";
import { PeriodPicker } from "../_components/period-picker";

const CARD = "rounded-lg border border-[#e5e5e5] bg-white p-3";

function Position({ position }: { position: number | null }) {
  return position === null ? <span title="Sem posição">–</span> : <span>{position}º</span>;
}

export default function ClientRankingPage() {
  const [period, setPeriod] = useState<ClientReportPeriodId>("this_month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [order, setOrder] = useState<RankingOrder>("efficiency");
  const [downloading, setDownloading] = useState(false);

  const missing = periodMissing(period, from, to);
  const query = useClientRanking(missing ? null : { period, ...(period === "custom" ? { from, to } : {}) });
  const data = query.data;
  const ranked: RankedRow[] = data ? rankClients(data.rows, order, data.minVacancies) : [];
  const unranked = ranked.filter((r) => r.position === null).length;

  const download = async () => {
    if (!data) return;
    setDownloading(true);
    try {
      const { buildGeneralReportPdf } = await import("@/modules/admin/infrastructure/general-report-pdf");
      buildGeneralReportPdf("Ranking de clientes", buildRankingReport(data, order), new Date()).save(
        rankingFileName(data.period.from, data.period.to),
      );
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente de novo.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div>
      <Link href="/relatorios" className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm text-[#737373] hover:text-[#1d1d1b] sm:min-h-0">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Relatórios
      </Link>
      <PageHeader title="Ranking de clientes" description="Quem mais usa o Freela no período, por eficiência e por outras contas." />

      <div className="mb-6 max-w-[794px] rounded-xl border border-[#e5e5e5] bg-white p-4">
        <PeriodPicker className="" period={period} from={from} to={to} onPeriod={setPeriod} onFrom={setFrom} onTo={setTo} />
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="sm:w-64">
            <label htmlFor="ranking-order" className="mb-1 block text-xs font-medium text-[#737373]">Ordem</label>
            <NativeSelect id="ranking-order" className="h-11 sm:h-10" value={order} onChange={(e) => setOrder(e.target.value as RankingOrder)}>
              {RANKING_ORDERS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </NativeSelect>
          </div>
          <Button type="button" variant="outline" onClick={download} disabled={!data || downloading} className="min-h-11 sm:min-h-0">
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
            {downloading ? "Montando o PDF…" : "Exportar PDF"}
          </Button>
        </div>
        {missing ? <p role="status" className="mt-2 text-sm text-[#424242]">{missing}</p> : null}
      </div>

      {query.isError ? (
        <div role="alert" className="max-w-[794px] rounded-xl border border-[#e5e5e5] bg-white p-6 text-sm text-[#1d1d1b]">
          <p>{query.error.message}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>Tentar de novo</Button>
        </div>
      ) : data ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-[#424242]">
            {data.period.label}: {periodText(data.period.from, data.period.to)}. {data.totals.clients} {data.totals.clients === 1 ? "cliente teve vaga" : "clientes tiveram vaga"} no período.
          </p>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Vagas abertas", String(data.totals.open)],
              ["Vagas concluídas", String(data.totals.completed)],
              ["Eficiência", efficiencyText(data.totals.efficiencyPct)],
              ["Faltas", String(data.totals.noShows)],
              ["Canceladas pelo cliente", String(data.totals.cancelledByClient)],
              ["Pago aos freelancers", reportMoney(data.totals.freelancerCents)],
              ["Taxa do Freela", reportMoney(data.totals.feeCents)],
            ].map(([label, value]) => (
              <div key={label} className={CARD}>
                <dt className="text-xs text-[#737373]">{label}</dt>
                <dd className="text-lg font-bold tabular-nums text-[#1d1d1b]">{value}</dd>
              </div>
            ))}
          </dl>

          {order === "efficiency" && unrankedNote(unranked, data.minVacancies) ? (
            <p className="text-sm text-[#424242]">{unrankedNote(unranked, data.minVacancies)}</p>
          ) : null}

          {ranked.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#d4d4d4] p-6 text-sm text-[#737373]">Nenhum cliente teve vaga neste período.</p>
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-xl border border-[#e5e5e5] bg-white md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#e5e5e5] text-left text-xs text-[#737373]">
                      <th scope="col" className="px-3 py-2 font-medium">Posição</th>
                      <th scope="col" className="px-3 py-2 font-medium">Cliente</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Abertas</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Concluídas</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Eficiência</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Faltas</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Canceladas</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Pago</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Taxa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map(({ row: r, position }) => (
                      <tr key={r.id} className="border-b border-[#f0f0f0] last:border-0">
                        <td className="px-3 py-2 tabular-nums"><Position position={position} /></td>
                        <td className="px-3 py-2">
                          <span className="block font-medium text-[#1d1d1b]">{r.name}</span>
                          <span className="block text-xs text-[#737373]">{placeText(r)} · plano {r.planName}</span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.open}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.completed}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{efficiencyText(r.efficiencyPct)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{noShowsText(r)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.cancelledByClient}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{reportMoney(r.freelancerCents)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{reportMoney(r.feeCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="flex flex-col gap-2 md:hidden">
                {ranked.map(({ row: r, position }) => (
                  <li key={r.id} className="rounded-lg border border-[#e5e5e5] bg-white p-3 text-sm">
                    <p className="font-medium text-[#1d1d1b]">
                      <span className="mr-2 tabular-nums text-[#737373]"><Position position={position} /></span>
                      {r.name}
                    </p>
                    <p className="text-xs text-[#737373]">{placeText(r)} · plano {r.planName}</p>
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                      {[
                        ["Eficiência", efficiencyText(r.efficiencyPct)],
                        ["Abertas", String(r.open)],
                        ["Concluídas", String(r.completed)],
                        ["Faltas", noShowsText(r)],
                        ["Canceladas", String(r.cancelledByClient)],
                        ["Pago", reportMoney(r.freelancerCents)],
                        ["Taxa", reportMoney(r.feeCents)],
                      ].map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-2">
                          <dt className="text-[#737373]">{label}</dt>
                          <dd className="font-semibold tabular-nums text-[#1d1d1b]">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            </>
          )}

          <section aria-labelledby="ranking-how" className="max-w-[794px] rounded-xl border border-[#e5e5e5] bg-white p-4 text-sm">
            <h2 id="ranking-how" className="font-semibold text-[#1d1d1b]">Como contamos</h2>
            <p className="mt-1 text-[#424242]">{RANKING_SCOPE_TEXT}</p>
            <dl className="mt-3 space-y-2">
              {rankingExplanations(data.minVacancies).map((e) => (
                <div key={e.title}>
                  <dt className="font-medium text-[#1d1d1b]">{e.title}</dt>
                  <dd className="text-[#424242]">
                    {e.what} <span className="text-[#737373]">Fonte: {e.source}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      ) : query.isFetching ? (
        <div role="status" aria-label="Carregando o ranking" className="h-64 max-w-[794px] animate-pulse rounded-xl bg-[#ececec]" />
      ) : null}
    </div>
  );
}
