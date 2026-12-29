"use client";

import { useEffect, useState } from "react";
import { Loader2, MapPin, Pencil, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { useAuth } from "@/modules/auth/application/use-auth";
import { useAdminContractor } from "@/modules/admin/application/use-admin-contractors";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  useAddressReviewEnabled,
  useLocationIssues,
} from "@/modules/admin/application/use-address-review";
import {
  CITY_NOT_RECOGNIZED_TEXT,
  DISABLED_NOTICE,
  EXACT_ADDRESS_EXPLAINER,
  OWN_ADDRESS_VACANCIES_NOTE,
  PIN_ONLY_ADMIN_NOTE,
  TRUNCATED_WARNING,
  addressLine,
  isFeatureDisabledError,
  levelLabel,
  levelTone,
  pageRangeText,
  startLabel,
  summaryCards,
  summarySource,
  upcomingStatsLines,
  vacancyStatusText,
} from "@/modules/admin/application/address-review-presentation";
import type { LocationIssueContractor } from "@/modules/admin/infrastructure/address-review-api";
import { EditContractorPanel } from "../empresas/_components/edit-contractor-panel";
import { PinLocationDialog, type PinTarget } from "./_components/pin-location-dialog";

const TONE_CLASS = {
  ok: "bg-green-50 text-green-800 border-green-200",
  warn: "bg-amber-50 text-amber-900 border-amber-200",
  bad: "bg-red-50 text-red-700 border-red-200",
} as const;

function pinTargetOf(item: LocationIssueContractor): PinTarget {
  return {
    contractorId: item.id,
    companyName: item.companyName,
    addressText: addressLine(item.address),
    location: item.location,
    cityRecognized: item.cityRecognized,
  };
}

/**
 * "Editar Empresa" aberto a partir desta página: lê a empresa INTEIRA (o salvar manda o e-mail de
 * contato e compara o telefone), só ela, quando o diálogo abre.
 */
function EditFromIssues({
  item,
  canPin,
  onClose,
  onPin,
}: {
  item: LocationIssueContractor;
  canPin: boolean;
  onClose: () => void;
  onPin: (target: PinTarget) => void;
}) {
  const detail = useAdminContractor(item.id);
  const full = detail.data ?? null;
  const gone = detail.isError && apiErrorOf(detail.error).code === "CONTRACTOR_NOT_FOUND";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="relative max-h-[88vh] overflow-y-auto" role="dialog" aria-label="Editar Empresa">
        <DialogClose onClick={onClose} />
        {!full && !detail.isError && (
          <div className="space-y-3 pt-6" aria-busy="true" aria-label="Carregando a empresa">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        )}
        {!full && detail.isError && (
          <div role="alert" className="space-y-2 pt-6 text-sm text-[#1d1d1b]">
            <p>{gone ? "Esta empresa não existe mais." : "Não conseguimos carregar os dados da empresa."}</p>
            {!gone && (
              <Button variant="outline" className="min-h-11 sm:min-h-0" onClick={() => void detail.refetch()}>
                Tentar de novo
              </Button>
            )}
          </div>
        )}
        {full && (
          <EditContractorPanel
            key={full.id}
            contractor={full}
            onClose={onClose}
            locationExtra={(location) =>
              canPin ? (
                <Button
                  variant="outline"
                  className="min-h-11 sm:min-h-0"
                  onClick={() =>
                    onPin({
                      contractorId: item.id,
                      companyName: full.companyName ?? item.companyName,
                      addressText: null,
                      location: location.after,
                      // A cidade pode ter mudado no salvar: a API confere.
                      cityRecognized: null,
                    })
                  }
                >
                  <MapPin className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Fixar no mapa
                </Button>
              ) : (
                <p className="text-xs text-[#737373]">{PIN_ONLY_ADMIN_NOTE}</p>
              )
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * "Endereços a conferir" (lote de 01/12, item 7; menu da Operação): as empresas sem endereço exato
 * no mapa (primeiro as com vaga próxima) e as vagas próximas com endereço próprio não exato. Sem o
 * endereço exato, o sistema não inicia o serviço sozinho. Ações: "Corrigir endereço" (o "Editar
 * Empresa" de sempre, que mostra o local antes e depois) e "Fixar no mapa" (só ADMIN/SUPER_ADMIN).
 * Chave da API (`ADMIN_ADDRESS_FIX_ENABLED`) desligada: só o aviso, sem erro.
 */
export default function EnderecosAConferirPage() {
  const { isChecking, allowed } = useAreaGuard("COMPANIES");
  const { isAdmin } = useAuth();
  const status = useAddressReviewEnabled(allowed);
  const [page, setPage] = useState(1);
  const list = useLocationIssues(page, allowed && status.enabled);
  const [editing, setEditing] = useState<LocationIssueContractor | null>(null);
  const [pinning, setPinning] = useState<PinTarget | null>(null);

  const data = list.data;
  const items = data?.contractors.items ?? [];
  const totalPages = data?.contractors.totalPages ?? 1;

  // A última empresa da última página saiu da lista (corrigida ou fixada): volta uma página.
  useEffect(() => {
    if (data && !list.isFetching && items.length === 0 && page > 1) {
      setPage((p) => Math.max(1, Math.min(p - 1, data.contractors.totalPages)));
    }
  }, [data, items.length, list.isFetching, page]);

  if (isChecking || !allowed || status.isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
      </div>
    );
  }

  const header = (
    <PageHeader
      title="Endereços a conferir"
      description="Empresas sem o endereço exato no mapa e vagas próximas com endereço próprio que não é exato. Sem o endereço exato, o sistema não inicia o serviço sozinho pela localização do freelancer."
      action={
        status.enabled ? (
          <Button variant="outline" size="sm" onClick={() => list.refetch()} disabled={list.isFetching}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${list.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        ) : undefined
      }
    />
  );

  const disabled = !status.enabled || (list.isError && isFeatureDisabledError(list.error));
  if (disabled) {
    return (
      <div>
        {header}
        <p
          role="status"
          data-testid="enderecos-desligado"
          className="rounded-lg border border-[#e5e5e5] bg-[#f7f7f7] p-4 text-sm text-[#1d1d1b]"
        >
          {DISABLED_NOTICE}
        </p>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {header}

      <section
        aria-label="O que é endereço exato"
        className="mb-4 space-y-1.5 rounded-lg border border-[#e5e5e5] bg-white p-4 text-sm text-[#1d1d1b]"
      >
        <p>
          <strong>O que é endereço exato:</strong> {EXACT_ADDRESS_EXPLAINER.what}
        </p>
        <p>
          <strong>Por que importa:</strong> {EXACT_ADDRESS_EXPLAINER.why}
        </p>
        <p className="text-[#737373]">{EXACT_ADDRESS_EXPLAINER.how}</p>
        {!isAdmin && <p className="text-xs text-[#737373]">{PIN_ONLY_ADMIN_NOTE}</p>}
      </section>

      {list.isLoading && <Skeleton className="h-32 w-full" />}
      {list.isError && !list.isLoading && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Não foi possível carregar a lista. Tente atualizar.
        </p>
      )}

      {data && (
        <>
          <div className="mb-2 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="enderecos-resumo">
            {summaryCards(data.summary).map((card) => (
              <div key={card.key} className="rounded-lg border border-[#e5e5e5] bg-white p-3">
                <p className="text-xs font-semibold text-[#737373]">{card.title}</p>
                <p className="mt-1 text-2xl font-bold text-[#1d1d1b] tabular-nums">{card.value}</p>
                <p className="mt-1 text-xs text-[#737373]">{card.detail}</p>
              </div>
            ))}
          </div>
          <p className="mb-4 text-[11px] text-[#737373]">{summarySource(data.generatedAt)}</p>
          {data.summary.upcomingVacanciesTruncated && (
            <p role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              {TRUNCATED_WARNING}
            </p>
          )}

          <section aria-label="Empresas sem endereço exato" className="mb-8">
            <h2 className="mb-1 text-base font-semibold text-[#1d1d1b]">Empresas sem endereço exato</h2>
            <p className="mb-3 text-xs text-[#737373]" data-testid="enderecos-paginacao">
              {pageRangeText(data.contractors.page, data.contractors.pageSize, data.contractors.total, totalPages)}
            </p>
            <ul className="space-y-2">
              {items.map((item) => {
                const stats = upcomingStatsLines(item.upcomingVacancies);
                const tone = levelTone(item.location);
                return (
                  <li
                    key={item.id}
                    className="rounded-lg border border-[#e5e5e5] bg-white p-3"
                    data-testid="enderecos-empresa"
                  >
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                      <p className="min-w-0 break-words text-sm font-semibold text-[#1d1d1b]">
                        {item.companyName || "Empresa sem nome"}
                        {item.networkName && (
                          <span className="ml-1 font-normal text-[#737373]">· rede {item.networkName}</span>
                        )}
                      </p>
                      <span
                        className={`inline-flex w-fit shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONE_CLASS[tone]}`}
                      >
                        {levelLabel(item.location)}
                      </span>
                    </div>
                    <p className="mt-1 break-words text-xs text-[#737373]">{addressLine(item.address)}</p>
                    {item.missingFieldsLabel && (
                      <p className="mt-1 text-xs font-medium text-[#8a5300]">{item.missingFieldsLabel}</p>
                    )}
                    {!item.cityRecognized && (
                      <p className="mt-1 text-xs font-medium text-red-700">{CITY_NOT_RECOGNIZED_TEXT}</p>
                    )}
                    <p className="mt-2 text-sm font-medium text-[#1d1d1b]">{stats.headline}</p>
                    {stats.detail && <p className="text-xs text-[#737373]">{stats.detail}</p>}
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <Button
                        variant="outline"
                        className="min-h-11 sm:min-h-0"
                        onClick={() => setEditing(item)}
                      >
                        <Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" />
                        Corrigir endereço
                      </Button>
                      {isAdmin && (
                        <Button
                          variant="outline"
                          className="min-h-11 sm:min-h-0"
                          onClick={() => setPinning(pinTargetOf(item))}
                          disabled={!item.cityRecognized}
                          title={item.cityRecognized ? undefined : CITY_NOT_RECOGNIZED_TEXT}
                        >
                          <MapPin className="mr-1.5 h-4 w-4" aria-hidden="true" />
                          Fixar no mapa
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {totalPages > 1 && (
              <div className="mt-3 flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  className="min-h-11 sm:min-h-0"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1 || list.isFetching}
                >
                  Anterior
                </Button>
                <span className="text-xs text-[#737373]">
                  Página {data.contractors.page} de {totalPages}
                </span>
                <Button
                  variant="outline"
                  className="min-h-11 sm:min-h-0"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages || list.isFetching}
                >
                  Próxima
                </Button>
              </div>
            )}
          </section>

          <section aria-label="Vagas próximas com endereço próprio não exato">
            <h2 className="mb-1 text-base font-semibold text-[#1d1d1b]">
              Vagas próximas com endereço próprio não exato ({data.vacancies.total})
            </h2>
            <p className="mb-3 text-xs text-[#737373]">{OWN_ADDRESS_VACANCIES_NOTE}</p>
            {data.vacancies.items.length === 0 ? (
              <p className="rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#737373]">
                Nenhuma vaga próxima com endereço próprio fora do endereço exato.
              </p>
            ) : (
              <ul className="space-y-2">
                {data.vacancies.items.map((v) => (
                  <li
                    key={v.id}
                    className="rounded-lg border border-[#e5e5e5] bg-white p-3"
                    data-testid="enderecos-vaga"
                  >
                    <p className="break-words text-sm font-semibold text-[#1d1d1b]">
                      {v.title}
                      {v.companyName ? <span className="font-normal text-[#737373]"> · {v.companyName}</span> : null}
                    </p>
                    <p className="text-xs text-[#737373]">
                      {startLabel(v.startTime) ?? "Sem horário"} · {vacancyStatusText(v)}
                    </p>
                    <p className="mt-1 text-xs font-medium text-[#8a5300]">{v.place.label}</p>
                    {v.address && <p className="mt-1 break-words text-xs text-[#737373]">Endereço da vaga: {v.address}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {editing && (
        <EditFromIssues
          item={editing}
          canPin={isAdmin}
          onClose={() => setEditing(null)}
          onPin={(target) => {
            setEditing(null);
            setPinning(target);
          }}
        />
      )}
      {pinning && <PinLocationDialog target={pinning} onClose={() => setPinning(null)} />}
    </div>
  );
}
