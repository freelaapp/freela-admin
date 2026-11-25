"use client";

import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import {
  downloadRotationReportCsv,
  type ReportFilters,
  type ReportItem,
  type RotationStatusFilter,
  type RotationWindowKind,
} from "@/modules/admin/infrastructure/rotation-api";
import { useRotationReport, useRotationSummary } from "@/modules/admin/application/use-rotation";
import {
  employerTitle,
  formatDayMonth,
  isRotationDisabled,
  modeBanner,
  shadowSummaryLine,
  situationLine,
  summaryExplanation,
  summaryHeadline,
  summarySource,
} from "@/modules/admin/application/rotation-presentation";
import { PairCard } from "./_components/pair-card";
import { EmployersTab } from "./_components/employers-tab";
import { ReleaseDialog, RevokeReleaseDialog } from "./_components/release-dialog";

const PAGE_SIZE = 50;

const STATUS_OPTIONS: Array<{ value: RotationStatusFilter | ""; label: string }> = [
  { value: "", label: "Todas as situações" },
  { value: "LIMIT", label: "No limite" },
  { value: "OVER", label: "Acima do limite" },
  { value: "WARN", label: "Perto" },
  { value: "RELEASED", label: "Liberado" },
];

type Tab = "pairs" | "employers";

/**
 * Página "Rodízio" (F3 do risco trabalhista, `ux-f3-f4` §3.2): quem está no limite de turnos com a
 * mesma empresa, com a conta e a fonte, e quem teria ficado de fora no modo "só contando". Ler pede
 * `JOBS`. Com a chave desligada na API, só a faixa "Rodízio desligado. Nada é contado.".
 */
export default function RodizioPage() {
  const { isChecking, allowed } = useAreaGuard("JOBS");
  const [tab, setTab] = useState<Tab>("pairs");
  const [windowKind, setWindowKind] = useState<RotationWindowKind>("LONG");
  // "Ver no rodízio" (ficha do freelancer) chega com ?providerGlobalId=...: o relatório só dessa pessoa.
  const [onlyProvider, setOnlyProvider] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("providerGlobalId");
    if (id) setOnlyProvider(id);
    if (params.get("window") === "SHORT") setWindowKind("SHORT");
  }, []);
  const [status, setStatus] = useState<RotationStatusFilter | "">("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [releasing, setReleasing] = useState<ReportItem | null>(null);
  const [revoking, setRevoking] = useState<ReportItem | null>(null);
  const [downloading, setDownloading] = useState(false);

  const summary = useRotationSummary(allowed);
  const mode = summary.data?.mode ?? "OFF";
  const on = allowed && mode !== "OFF";
  const filters: ReportFilters = {
    window: windowKind,
    status,
    q,
    page,
    pageSize: PAGE_SIZE,
    ...(onlyProvider ? { providerGlobalId: onlyProvider } : {}),
  };
  const report = useRotationReport(filters, on && tab === "pairs");

  if (isChecking || !allowed) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
      </div>
    );
  }

  const params = summary.data?.params ?? report.data?.params ?? null;
  const days = (w: RotationWindowKind) => (w === "LONG" ? params?.longDays : params?.shortDays);

  async function handleCsv() {
    setDownloading(true);
    try {
      const blob = await downloadRotationReportCsv({
        window: windowKind,
        status,
        q,
        ...(onlyProvider ? { providerGlobalId: onlyProvider } : {}),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "rodizio.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Não foi possível baixar o CSV.");
    } finally {
      setDownloading(false);
    }
  }

  const header = (
    <PageHeader
      title="Rodízio"
      description={
        summary.data ? `${situationLine(mode)}${summary.data.shadowSince ? ` desde ${formatDayMonth(summary.data.shadowSince.slice(0, 10))}` : ""}` : "Limite de turnos do mesmo freelancer com a mesma empresa."
      }
    />
  );

  if (summary.isLoading) {
    return (
      <div>
        {header}
        <div className="space-y-3" aria-label="Carregando">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (summary.isError) {
    return (
      <div>
        {header}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-red-600">Não foi possível carregar o rodízio.</span>
          <Button variant="outline" size="sm" onClick={() => summary.refetch()}>
            Tentar de novo
          </Button>
        </div>
      </div>
    );
  }

  if (mode === "OFF") {
    return (
      <div>
        {header}
        <p role="status" className="rounded-lg border border-[#e5e5e5] bg-white p-4 text-sm text-[#737373]">
          {modeBanner("OFF")}
        </p>
      </div>
    );
  }

  const data = report.data;
  const items = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const sum = data?.summary ?? null;
  const reportWindow = data?.window ?? windowKind;
  const warnAt = sum ? (reportWindow === "LONG" ? sum.warnAt.long : sum.warnAt.short) : null;
  const limit = params ? (reportWindow === "LONG" ? params.longLimit : params.shortLimit) : null;
  const banner = modeBanner(mode);

  return (
    <div className="space-y-4">
      {header}
      {banner && (
        <p role="status" className="rounded-lg border border-[#e5e5e5] bg-[#f7f7f7] p-3 text-sm text-[#737373]">
          {banner}
        </p>
      )}

      <div role="tablist" aria-label="Rodízio" className="flex gap-2">
        {(
          [
            ["pairs", "Pares"],
            ["employers", "Empregadores"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            role="tab"
            type="button"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`min-h-11 rounded-md px-3 text-sm font-medium sm:min-h-0 sm:py-1.5 ${
              tab === value ? "bg-[#1d1d1b] text-white" : "bg-white text-[#737373] ring-1 ring-[#e5e5e5]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "employers" ? (
        <EmployersTab />
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div role="group" aria-label="Janela" className="flex gap-2">
              {(["LONG", "SHORT"] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={windowKind === w}
                  onClick={() => {
                    setWindowKind(w);
                    setPage(1);
                  }}
                  className={`min-h-11 rounded-md px-3 text-sm sm:min-h-0 sm:py-1.5 ${
                    windowKind === w ? "bg-[#eca826] font-semibold text-[#1d1d1b]" : "bg-white text-[#737373] ring-1 ring-[#e5e5e5]"
                  }`}
                >
                  {days(w) ? `Janela de ${days(w)} dias` : w === "LONG" ? "Janela longa" : "Janela curta"}
                </button>
              ))}
            </div>
            <select
              aria-label="Situação"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as RotationStatusFilter | "");
                setPage(1);
              }}
              className="h-11 rounded-md border border-[#e5e5e5] bg-white px-2 text-sm sm:h-9"
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <Input
              aria-label="Empresa ou freelancer"
              placeholder="Empresa ou freelancer"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="h-11 sm:h-9 sm:max-w-xs"
            />
            <Button variant="outline" className="min-h-11 sm:min-h-0" onClick={() => void handleCsv()} disabled={downloading}>
              {downloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              Baixar CSV
            </Button>
          </div>

          {onlyProvider && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-[#737373]">
              Mostrando só um freelancer.
              <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => setOnlyProvider("")}>
                Ver todos
              </Button>
            </p>
          )}

          {report.isLoading ? (
            <div className="space-y-3" aria-label="Carregando">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : report.isError ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-red-600">
                {isRotationDisabled(report.error) ? modeBanner("OFF") : "Não foi possível carregar o relatório."}
              </span>
              <Button variant="outline" size="sm" onClick={() => report.refetch()}>
                Tentar de novo
              </Button>
            </div>
          ) : (
            <>
              {sum && limit !== null && (
                <section aria-label="Resumo" className="rounded-lg border border-[#e5e5e5] bg-white p-3 text-xs text-[#737373]">
                  <p className="text-sm font-semibold text-[#1d1d1b]">
                    Resumo · janela de {days(reportWindow)} dias
                  </p>
                  <p className="mt-1 text-[#1d1d1b]">{summaryHeadline(sum)}</p>
                  <p>{summaryExplanation(days(reportWindow) ?? 0, limit, warnAt)}</p>
                  <p>{summarySource(sum.source)}</p>
                  <p className="mt-1">
                    {shadowSummaryLine(mode, sum.shadowSummary, summary.data?.shadowSince ?? null)}
                  </p>
                  {sum.excludedNoJob > 0 && (
                    <p>
                      {sum.excludedNoJob} {sum.excludedNoJob === 1 ? "turno ficou" : "turnos ficaram"} de fora da conta por
                      não terem serviço e terem passado de 48 h.
                    </p>
                  )}
                </section>
              )}

              {(data?.byEmployer.length ?? 0) > 0 && (
                <section aria-label="Por empresa" className="rounded-lg border border-[#e5e5e5] bg-white p-3">
                  <p className="text-sm font-semibold text-[#1d1d1b]">Por empresa</p>
                  <ul className="mt-1 space-y-0.5 text-xs text-[#1d1d1b]">
                    {data!.byEmployer.map((e) => (
                      <li key={e.employerGroup.key} className="flex justify-between gap-2">
                        <span>
                          {employerTitle(e.employerGroup)} (
                          {e.employerGroup.stores.length > 1
                            ? `${e.employerGroup.stores.length} lojas`
                            : "só este cadastro"}
                          )
                        </span>
                        <span>
                          {e.pairsAtLimit} {e.pairsAtLimit === 1 ? "par" : "pares"}
                          {e.pairsWarn > 0 ? ` · ${e.pairsWarn} perto` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {items.length === 0 ? (
                <p className="text-sm text-[#737373]">Nenhum par perto do limite agora.</p>
              ) : (
                <ul className="space-y-2">
                  {items.map((item) => (
                    <PairCard
                      key={`${item.providerGlobalId}-${item.employerGroup.key}`}
                      item={item}
                      mode={mode}
                      onRelease={setReleasing}
                      onRevoke={setRevoking}
                    />
                  ))}
                </ul>
              )}

              {totalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-[#737373]">
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Anterior
                  </Button>
                  <span>
                    Página {page} de {totalPages} · {data?.total} pares
                  </span>
                  <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                    Próxima
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {releasing && (
        <ReleaseDialog
          target={{
            providerGlobalId: releasing.providerGlobalId,
            contractorId: releasing.employerGroup.stores[0]?.contractorId ?? "",
            providerName: releasing.providerName ?? "Freelancer",
            employerLabel: employerTitle(releasing.employerGroup),
            storeNames: releasing.employerGroup.stores.map((s) => s.name),
            todayLine: (() => {
              const c = windowKind === "SHORT" ? releasing.short : releasing.long;
              const atLimit = releasing.status === "LIMIT" || releasing.status === "OVER";
              return `Hoje: ${c.peak} de ${c.limit} em ${c.days} dias${atLimit ? " (no limite)" : ""}`;
            })(),
          }}
          summary={summary.data}
          onClose={() => setReleasing(null)}
        />
      )}
      {revoking?.release && (
        <RevokeReleaseDialog
          release={{ id: revoking.release.id, validUntil: revoking.release.validUntil }}
          providerName={revoking.providerName ?? "Freelancer"}
          onClose={() => setRevoking(null)}
        />
      )}
    </div>
  );
}
