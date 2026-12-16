"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { missingFilter, periodText, reportFileName } from "@/modules/admin/application/client-report-presentation";
import { useClientReport, useReportClients } from "@/modules/admin/application/use-client-report";
import {
  CLIENT_REPORT_PERIODS,
  type ClientReportParams,
  type ClientReportPeriodId,
  type ReportClient,
} from "@/modules/admin/infrastructure/client-report-api";
import { downloadClientReportPdf } from "@/modules/admin/infrastructure/client-report-pdf";
import { ClientPicker } from "./_components/client-picker";
import { ClientReportSheet } from "./_components/client-report-sheet";
import { ReportExplanations } from "./_components/report-explanations";
import { SheetPreview } from "./_components/sheet-preview";

/** "YYYY-MM-DD" de hoje em Brasília. */
const todayInBrasilia = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

const DATE_INPUT =
  "h-11 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/40 sm:h-10";

export default function ClientReportPage() {
  const clients = useReportClients();
  const [client, setClient] = useState<ReportClient | null>(null);
  const [period, setPeriod] = useState<ClientReportPeriodId>("this_month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [request, setRequest] = useState<(ClientReportParams & { at: number }) | null>(null);
  const [tried, setTried] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);

  const query = useClientReport(request);
  const report = query.data;
  const missing = missingFilter({ clientId: client?.id ?? null, period, from, to });
  const changed =
    request !== null &&
    (request.clientId !== client?.id ||
      request.period !== period ||
      (period === "custom" && (request.from !== from || request.to !== to)));
  const fileName = report
    ? reportFileName(report.client.name, report.period.from, report.period.to)
    : "";

  // Quem usar Ctrl+P recebe o mesmo nome de arquivo do botão.
  useEffect(() => {
    if (!fileName) return;
    const before = document.title;
    document.title = fileName.replace(/\.pdf$/, "");
    return () => {
      document.title = before;
    };
  }, [fileName]);

  const generate = () => {
    setTried(true);
    if (missing || !client) return;
    setRequest({
      clientId: client.id,
      period,
      ...(period === "custom" ? { from, to } : {}),
      at: Date.now(),
    });
  };

  const download = async () => {
    if (!sheet.current || !report) return;
    setDownloading(true);
    try {
      await downloadClientReportPdf(sheet.current, fileName);
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente de novo.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div>
      {/* Margem zero só enquanto esta tela está aberta: outras telas têm impressão própria. */}
      <style>{"@page { size: A4 portrait; margin: 0; }"}</style>

      <div className="print:hidden">
        <Link
          href="/relatorios"
          className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm text-[#737373] hover:text-[#1d1d1b] sm:min-h-0"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> Relatórios
        </Link>
        <PageHeader
          title="Relatório do cliente"
          description="Uma página por cliente, com as vagas pela data do turno. Para clientes fora do plano Premium."
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            generate();
          }}
          className="mb-6 max-w-[794px] rounded-xl border border-[#e5e5e5] bg-white p-4"
        >
          <ClientPicker
            clients={clients.data ?? []}
            value={client}
            onChange={setClient}
            disabled={!clients.data}
            placeholder={clients.isLoading ? "Carregando clientes…" : undefined}
          />
          {clients.isError ? (
            <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#b91c1c]">
              <span>{clients.error.message}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => clients.refetch()}>
                Tentar de novo
              </Button>
            </div>
          ) : null}

          <fieldset className="mt-4">
            <legend className="mb-1 text-xs font-medium text-[#737373]">Período</legend>
            <div className="flex flex-wrap gap-2">
              {CLIENT_REPORT_PERIODS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={period === p.id}
                  onClick={() => setPeriod(p.id)}
                  className={
                    period === p.id
                      ? "h-11 cursor-pointer rounded-lg border border-[#eca826] bg-[#eca826] px-3 text-sm font-semibold text-[#1d1d1b] sm:h-9"
                      : "h-11 cursor-pointer rounded-lg border border-[#e5e5e5] bg-white px-3 text-sm text-[#424242] transition-colors hover:bg-[#f7f7f7] sm:h-9"
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>
          </fieldset>
          {period === "custom" ? (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:max-w-md sm:grid-cols-2">
              <label className="text-xs font-medium text-[#737373]">
                Data inicial
                <input
                  type="date"
                  value={from}
                  max={to || todayInBrasilia()}
                  onChange={(e) => setFrom(e.target.value)}
                  className={`mt-1 ${DATE_INPUT}`}
                />
              </label>
              <label className="text-xs font-medium text-[#737373]">
                Data final
                <input
                  type="date"
                  value={to}
                  min={from || undefined}
                  max={todayInBrasilia()}
                  onChange={(e) => setTo(e.target.value)}
                  className={`mt-1 ${DATE_INPUT}`}
                />
              </label>
            </div>
          ) : null}

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button type="submit" disabled={query.isFetching} className="min-h-11 text-[#1d1d1b] sm:min-h-0">
              {query.isFetching ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <FileText className="h-4 w-4" aria-hidden />
              )}
              {query.isFetching ? "Gerando…" : "Gerar relatório"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={download}
              disabled={!report || query.isFetching || downloading}
              className="min-h-11 sm:min-h-0"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Download className="h-4 w-4" aria-hidden />
              )}
              {downloading ? "Montando o PDF…" : "Exportar PDF"}
            </Button>
          </div>
          {tried && missing ? (
            <p role="alert" className="mt-2 text-sm text-[#b91c1c]">
              {missing}
            </p>
          ) : null}
          {report && changed ? (
            <p role="status" className="mt-2 text-sm text-[#424242]">
              Os filtros mudaram. Abaixo ainda está {report.client.name},{" "}
              {periodText(report.period.from, report.period.to)}. Clique em “Gerar relatório” para atualizar.
            </p>
          ) : null}
        </form>
      </div>

      {query.isError ? (
        <div
          role="alert"
          className="max-w-[794px] rounded-xl border border-[#e5e5e5] bg-white p-6 text-sm text-[#1d1d1b] print:hidden"
        >
          <p>{query.error.message}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => query.refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : report ? (
        <>
          <div className="max-w-[796px] border border-[#e5e5e5] print:border-0">
            <SheetPreview>
              <ClientReportSheet ref={sheet} report={report} />
            </SheetPreview>
          </div>
          <ReportExplanations report={report} />
        </>
      ) : query.isFetching ? (
        <div
          role="status"
          aria-label="Gerando relatório"
          className="aspect-[794/1123] max-w-[794px] animate-pulse rounded-xl bg-[#ececec] print:hidden"
        />
      ) : (
        <p className="max-w-[794px] rounded-xl border border-dashed border-[#d4d4d4] p-6 text-sm text-[#737373] print:hidden">
          Escolha o cliente e o período e clique em “Gerar relatório”. A página aparece aqui igual ao PDF.
        </p>
      )}
    </div>
  );
}
