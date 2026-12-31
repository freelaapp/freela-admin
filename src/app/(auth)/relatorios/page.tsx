"use client";

import { useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Users, Building2, MapPin, Briefcase, DollarSign, XCircle, FileText, Trophy, Download, X, Loader2, Info, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useAdminMetrics } from "@/modules/admin/application/use-admin-metrics";
import { useFreelancersReport } from "@/modules/admin/application/use-freelancers-report";
import { useCatalogRoles } from "@/modules/admin/application/use-admin-catalog";
import { formatCargo } from "@/modules/admin/application/use-export-providers";
import { useAdminContractors } from "@/modules/admin/application/use-admin-contractors";
import { formatInstantDate } from "@/lib/date.utils";
import { buildGeneralReport } from "@/modules/admin/application/general-reports";
import { toast } from "sonner";

const reports = [
  { key: "overview", title: "Visão Geral da Plataforma", description: "Métricas consolidadas de usuários, jobs e receita", icon: DollarSign },
  { key: "freelancers", title: "Freelancers mais ativos", description: "Top 50 por serviços concluídos (base inteira, só Bares & Restaurantes)", icon: Users },
  { key: "empresas", title: "Empresas que mais contratam", description: "Ranking de empresas por volume de contratações", icon: Building2 },
  { key: "cidades", title: "Cidades com maior demanda", description: "Análise geográfica de demanda por freelancers", icon: MapPin },
  { key: "cargos", title: "Cargos com mais freelancers", description: "Oferta de freelancers por cargo (não é demanda de vagas)", icon: Briefcase },
  { key: "cancelamentos", title: "Cancelamentos", description: "Vagas e jobs cancelados + taxa sobre o total (Bares & Restaurantes)", icon: XCircle },
];

export default function RelatoriosPage() {
  const [openReport, setOpenReport] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  // O aviso vale só para os seis relatórios gerais: aparece ao abrir o primeiro deles, e não na
  // entrada da aba, onde fica o relatório do cliente.
  const [pendingReport, setPendingReport] = useState<string | null>(null);

  const requestReport = (key: string) => {
    if (sessionStorage.getItem("relatorios-alert-dismissed")) setOpenReport(key);
    else setPendingReport(key);
  };
  const dismissAlert = () => {
    sessionStorage.setItem("relatorios-alert-dismissed", "true");
    setOpenReport(pendingReport);
    setPendingReport(null);
  };

  // Cada relatório busca só o que usa, e só quando é aberto.
  const needsMetrics = openReport === "overview" || openReport === "cancelamentos";
  const needsContractors = openReport === "empresas" || openReport === "cidades";
  const freelancersKind =
    openReport === "freelancers" ? "top" : openReport === "cidades" ? "city" : openReport === "cargos" ? "service" : null;
  const metrics = useAdminMetrics(undefined, { enabled: needsMetrics, refetchInterval: false });
  const freelancers = useFreelancersReport(freelancersKind);
  const contractors = useAdminContractors(needsContractors);
  const { data: catalogRoles } = useCatalogRoles();
  const report = buildGeneralReport(openReport, {
    metrics: metrics.data,
    freelancers: freelancers.data,
    contractors: contractors.data,
    serviceName: (slug) =>
      catalogRoles?.find((r) => r.slug === slug || r.aliases?.includes(slug))?.name ?? formatCargo(slug),
  });
  const loadFailed =
    (needsMetrics && metrics.isError) ||
    (needsContractors && contractors.isError) ||
    (freelancersKind !== null && freelancers.isError);
  const selectedReport = reports.find((r) => r.key === openReport);

  const handleDownloadPDF = async () => {
    if (!report || !selectedReport) return;
    setDownloading(true);
    try {
      const { buildGeneralReportPdf } = await import("@/modules/admin/infrastructure/general-report-pdf");
      buildGeneralReportPdf(selectedReport.title, report, new Date()).save(
        `relatorio-${selectedReport.key}-${new Date().toISOString().slice(0, 10)}.pdf`,
      );
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente de novo.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div>
      <PageHeader title="Relatórios" description="Relatórios automáticos da operação" />

      <Link
        href="/relatorios/cliente"
        className="mb-3 flex items-center gap-4 rounded-xl border border-[#eca826] bg-white p-5 transition-colors hover:bg-[#eca826]/5"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#eca826]">
          <FileText className="h-5 w-5 text-[#1d1d1b]" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-[#1d1d1b]">Relatório do cliente</span>
          <span className="mt-1 block text-sm text-[#424242]">
            Escolha um cliente e um período, veja a página na tela e baixe em PDF.
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-[#737373]" aria-hidden />
      </Link>

      <Link
        href="/relatorios/ranking"
        className="mb-6 flex items-center gap-4 rounded-xl border border-[#eca826] bg-white p-5 transition-colors hover:bg-[#eca826]/5"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#eca826]">
          <Trophy className="h-5 w-5 text-[#1d1d1b]" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-[#1d1d1b]">Ranking de clientes</span>
          <span className="mt-1 block text-sm text-[#424242]">
            Veja quem mais usa o Freela no período, por eficiência e por outras contas, e baixe em PDF.
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-[#737373]" aria-hidden />
      </Link>

      <h2 className="mb-3 text-sm font-semibold text-[#1d1d1b]">Relatórios gerais</h2>

      <Dialog open={pendingReport !== null} onOpenChange={() => setPendingReport(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center gap-2">
                <Info className="w-5 h-5 text-[#eca826]" />
                Antes de abrir
              </span>
            </DialogTitle>
            <DialogDescription>
              Os relatórios usam dados reais da plataforma. Alguns campos podem conter dados de
              teste ou estar incompletos.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={dismissAlert} className="bg-[#eca826] text-white hover:bg-[#d4951e]">
              Entendi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {reports.map((r) => (
          <button
            key={r.title}
            onClick={() => requestReport(r.key)}
            className="text-left bg-white rounded-xl border border-[#e5e5e5] p-5 hover:border-[#eca826]/30 transition-colors cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-lg bg-[#eca826]/10 flex items-center justify-center mb-3 group-hover:bg-[#eca826]/20 transition-colors">
              <r.icon className="w-5 h-5 text-[#eca826]" />
            </div>
            <h3 className="font-semibold text-[#1d1d1b] text-sm">{r.title}</h3>
            <p className="text-xs text-[#737373] mt-1">{r.description}</p>
          </button>
        ))}
      </div>

      <Dialog open={!!openReport} onOpenChange={() => setOpenReport(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#eca826]" />
                {selectedReport?.title}
              </span>
            </DialogTitle>
          </DialogHeader>

          <div className="bg-white p-6 space-y-6">
            <div className="text-center border-b border-[#e5e5e5] pb-4">
              <h2 className="text-xl font-bold text-[#1d1d1b]">{selectedReport?.title}</h2>
              <p className="text-sm text-[#737373]">Gerado em {formatInstantDate(new Date())}</p>
            </div>

            {!report && (
              <p role="status" className="text-center text-sm text-[#737373]">
                {loadFailed ? "Não foi possível carregar os dados. Feche e tente de novo." : "Carregando os dados…"}
              </p>
            )}

            {report && (
              <div className="space-y-4">
                <h3 className="font-semibold text-[#1d1d1b]">{report.heading}</h3>
                {report.cards && (
                  <div className="grid grid-cols-2 gap-3">
                    {report.cards.map((c) => (
                      <div key={c.label} className="bg-[#f7f7f7] rounded-lg p-3">
                        <p className="text-xs text-[#737373]">{c.label}</p>
                        <p className="text-lg font-bold text-[#1d1d1b]">{c.value}</p>
                        {c.note && <p className="text-[10px] text-[#737373]">{c.note}</p>}
                      </div>
                    ))}
                  </div>
                )}
                {report.table && (
                  <div className="max-h-[55vh] overflow-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[#e5e5e5]">
                          {report.table.head.map((h) => (
                            <th key={h} className="text-left py-2 pr-3 text-[#737373] font-medium">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {report.table.rows.map((row, i) => (
                          <tr key={i} className="border-b border-[#e5e5e5]/50">
                            {row.map((cell, k) => (
                              <td key={k} className="py-2 pr-3">{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {report.notes?.map((note) => (
                  <p key={note} className="text-xs text-[#525252]">
                    {note}
                  </p>
                ))}
              </div>
            )}

            <div className="text-center text-xs text-[#737373] pt-4 border-t border-[#e5e5e5]">
              Freela Food Admin — Relatório gerado automaticamente
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpenReport(null)} className="border-[#e5e5e5] text-[#737373]">
              <X className="w-4 h-4 mr-2" />
              Fechar
            </Button>
            <Button onClick={handleDownloadPDF} disabled={downloading || !report} className="bg-[#eca826] text-white hover:bg-[#d4951e]">
              {downloading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Gerando...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 mr-2" />
                  Baixar PDF
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
