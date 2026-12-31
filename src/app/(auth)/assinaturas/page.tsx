"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import axios from "axios";
import {
  BadgePercent,
  CalendarPlus,
  Gift,
  Loader2,
  PlusCircle,
  Search,
  X,
} from "lucide-react";
import { formatInstantDate } from "@/lib/date.utils";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChoicePills } from "@/components/ui/choice-pills";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useActivePlanCodes,
  useLiveCardStatus,
  usePlanPrices,
  useRenewalChargeRead,
  useSubscriptionDetail,
  useSubscriptionMutations,
  useSubscriptions,
} from "@/modules/admin/application/use-admin-subscriptions";
import { useFeesToReview, useOffers } from "@/modules/admin/application/use-admin-offers";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import {
  PLAN_LABEL,
  assignablePlanOptions,
  offerPlanOptions,
} from "@/modules/admin/domain/assignable-plans";
import {
  LEGACY_TABLE_LABEL,
  NOVA_PRICE_TABLE,
  NOVA_TABLE_LABEL,
  isNovaStore,
  isUpgrade,
  planName,
  priceTableLabel,
  type OfferFields,
} from "@/modules/admin/domain/plan-display";
import type { AdminOffer } from "@/modules/admin/infrastructure/offers-api";
import { storeDisplayName } from "@/modules/admin/infrastructure/subscriptions-api";
import type {
  AdminActionType,
  PlanCode,
  SubscriptionRow,
} from "@/modules/admin/infrastructure/subscriptions-api";
import { trialListBadge } from "@/modules/admin/domain/fixed-job-trial";
import { feeCellText, waiverBadgeLabel } from "@/modules/admin/domain/network-setup";
import {
  CYCLE_UNAVAILABLE,
  canAdjustQuota,
  cycleView,
  quotaCell,
  quotaSummary,
} from "@/modules/admin/application/subscription-quota-presentation";
import {
  courtesyEndNotice,
  currentPlanPriceLine,
  extendedPeriodEnd,
  paidAheadCourtesyText,
  paidAheadDirectChangeText,
  paidAheadUntil,
  renewalAutoEligible,
  renewalPixCancelWarning,
} from "@/modules/admin/domain/subscription-notices";
import {
  CardStopConfirmDialog,
  type CardGuardedAction,
} from "./_components/card-stop-confirm-dialog";
import { FeesToReviewTab } from "./_components/fees-to-review-tab";
import { FixedJobTrialSection } from "./_components/fixed-job-trial-section";
import { OfferChangeConfirm } from "./_components/offer-change-confirm";
import { OfferChangesSection } from "./_components/offer-changes-section";
import { PlanCardSection } from "./_components/plan-card-section";
import { PlanPixSection } from "./_components/plan-pix-section";
import { PlanPriceSection } from "./_components/plan-price-section";
import { RenewalPixBlock } from "./_components/renewal-pix-block";



const ACTION_LABEL: Record<AdminActionType, string> = {
  PLAN_ASSIGNED: "Plano alterado",
  PLAN_SCHEDULED: "Downgrade agendado",
  COURTESY_GRANTED: "Cortesia concedida",
  COURTESY_REVOKED: "Cortesia encerrada",
  PERIOD_EXTENDED: "Ciclo estendido",
  QUOTA_ADJUSTED: "Cota ajustada",
  CANCELLED: "Assinatura cancelada",
  NOT_RENEWED: "Não renovado (voltou ao Grátis)",
  FIXED_JOB_TRIAL_GRANTED: "Teste de vaga fixa liberado",
  FIXED_JOB_TRIAL_UPDATED: "Teste de vaga fixa alterado",
  FIXED_JOB_TRIAL_REVOKED: "Teste de vaga fixa encerrado",
  FEE_WAIVER_GRANTED: "Semana sem taxa",
  FEE_WAIVER_REVOKED: "Semana sem taxa encerrada antes do prazo",
  NETWORK_OWNER_SET: "Virou matriz de rede",
  NETWORK_UNIT_CREATED: "Loja criada pelo painel na rede",
  PLAN_PRICE_SET: "Preço combinado definido",
  PLAN_PRICE_CHANGED: "Preço combinado alterado",
  PLAN_PRICE_REMOVED: "Preço combinado tirado",
};

const fmtDate = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
};

const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR");
};

const fmtCnpj = (cnpj: string | null) => {
  if (!cnpj) return "—";
  const d = cnpj.replace(/\D/g, "");
  if (d.length !== 14) return cnpj;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
};

/** Aviso amarelo de um formulário (antes de salvar). */
function FormNotice({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="note" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 break-words">
      {text}
    </p>
  );
}

/** Aviso azul de "pago adiantado": informa, não pede nada. */
function InfoNotice({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="note" className="rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900 break-words">
      {text}
    </p>
  );
}

/** Coluna "Teste vaga fixa": valendo em destaque; acabado discreto, mas visível. */
function FixedJobTrialCell({ trial }: { trial: SubscriptionRow["fixedJobTrial"] }) {
  const badge = trialListBadge(trial);
  if (!badge) return <span className="text-neutral-400">—</span>;
  return (
    <Badge variant={badge.active ? "warning" : "muted"} className="tabular-nums">
      {badge.label}
    </Badge>
  );
}

/**
 * Coluna "Vagas no mês": Premium com "12 de 30" e selo perto/no limite. Na
 * tabela nova, o contador do ciclo com o texto da API.
 */
function QuotaCellView({ row }: { row: SubscriptionRow }) {
  const { quota } = row;
  const view = cycleView(row, quota);
  if (view.kind === "missing") {
    return <span className="text-neutral-500">{CYCLE_UNAVAILABLE}</span>;
  }
  if (view.kind === "cycle") {
    return (
      <div className="min-w-[12rem] tabular-nums text-neutral-600" title={view.cycle.calc}>
        <span className="block">{view.cycle.label}</span>
        {view.cycle.extrasLabel && (
          <span className="block text-xs text-neutral-500">{view.cycle.extrasLabel}</span>
        )}
      </div>
    );
  }
  const cell = quotaCell(quota);
  return (
    <div className="flex items-center gap-2 tabular-nums text-neutral-600">
      <span>{cell.text}</span>
      {cell.flag && <Badge variant={cell.flag.variant}>{cell.flag.label}</Badge>}
    </div>
  );
}

/**
 * Nome de um código solto (troca agendada, por exemplo): na tabela nova, o da
 * oferta; senão, o rótulo de hoje.
 */
function codeName(code: PlanCode, offers: readonly AdminOffer[] | undefined): string {
  return planName(code, offers?.find((offer) => offer.code === code));
}

function PlanBadge({ code, offer }: { code: PlanCode; offer: OfferFields }) {
  const variant =
    code === "ENTERPRISE" ? "secondary" : code === "VIP" ? "default" : code === "BASIC" ? "outline" : "outline";
  return <Badge variant={variant}>{planName(code, { display: offer.display })}</Badge>;
}

/**
 * Assinaturas das empresas: plano vigente, cota do mês e as ações comerciais
 * (cortesia, extensão de ciclo, ajuste de cota).
 *
 * Toda ação daqui mexe no que se cobra de um cliente, então a tela sempre mostra
 * a trilha de quem fez o quê — e o campo de motivo aparece junto da ação, não
 * escondido atrás de um "avançado".
 */
export default function AssinaturasPage() {
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [planFilter, setPlanFilter] = useState<PlanCode | "">("");
  const [tableFilter, setTableFilter] = useState("");
  // Coluna e filtro "Tabela" só quando a API diz que a tabela nova está valendo.
  const offers = useOffers();
  const novaActive = offers.data?.novaActive === true;
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<SubscriptionRow | null>(null);

  const params = useMemo(
    () => ({
      page,
      pageSize: 20,
      ...(search ? { search } : {}),
      ...(planFilter ? { planCode: planFilter } : {}),
      // A API de hoje recusa parâmetro que não conhece: só com a tabela valendo.
      ...(novaActive && tableFilter ? { priceTable: tableFilter } : {}),
    }),
    [page, search, planFilter, novaActive, tableFilter],
  );

  const { data, isLoading, isError, refetch } = useSubscriptions(params);
  const rows = data?.rows ?? [];
  const meta = data?.meta;
  const columns = 8;

  // Só com a API que tem as rotas novas. A aba aparece com a tabela nova valendo,
  // ou se sobrou taxa para olhar depois de a chave ser desligada.
  const fees = useFeesToReview(!!offers.data);
  const feeCount = (fees.data?.items.length ?? 0) + (fees.data?.unreadable ?? 0);
  const showFees = feeCount > 0 || (novaActive && (!!fees.data || fees.isError));
  const [tab, setTab] = useState("stores");
  const activeTab = showFees ? tab : "stores";

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  return (
    <div>
      <PageHeader
        title="Assinaturas"
        description="Plano de cada empresa, cota do mês e cortesias. Toda ação fica registrada."
      />

      <Tabs value={activeTab} onValueChange={setTab}>
        {showFees && (
          <TabsList className="mb-4 h-auto max-w-full flex-wrap">
            <TabsTrigger value="stores" aria-pressed={activeTab === "stores"} className="min-h-10">
              Empresas
            </TabsTrigger>
            <TabsTrigger value="fees" aria-pressed={activeTab === "fees"} className="min-h-10">
              {fees.data ? `Taxas a conferir (${feeCount})` : "Taxas a conferir"}
            </TabsTrigger>
          </TabsList>
        )}

        <TabsContent value="fees">
          <FeesToReviewTab />
        </TabsContent>

        <TabsContent value="stores" className="mt-0">
          <form onSubmit={submitSearch} className="flex flex-wrap items-end gap-3 mb-5">
            <div className="flex-1 min-w-[220px]">
              <Label htmlFor="busca">Buscar empresa</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                <Input
                  id="busca"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Nome fantasia, nome da loja ou CNPJ"
                  className="pl-9"
                />
              </div>
            </div>
            <div className="w-[190px]">
              <Label htmlFor="plano">Plano</Label>
              <NativeSelect
                id="plano"
                value={planFilter}
                onChange={(e) => {
                  setPlanFilter(e.target.value as PlanCode | "");
                  setPage(1);
                }}
              >
                <option value="">Todos</option>
                {(Object.keys(PLAN_LABEL) as PlanCode[]).map((code) => (
                  <option key={code} value={code}>
                    {PLAN_LABEL[code]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            {novaActive && (
              <div className="w-[210px]">
                <Label htmlFor="tabela">Tabela</Label>
                <NativeSelect
                  id="tabela"
                  value={tableFilter}
                  onChange={(e) => {
                    setTableFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Todas</option>
                  <option value="legada_2025">{LEGACY_TABLE_LABEL}</option>
                  <option value={NOVA_PRICE_TABLE}>{NOVA_TABLE_LABEL}</option>
                </NativeSelect>
              </div>
            )}
            <Button type="submit" variant="secondary">
              Filtrar
            </Button>
          </form>

          <div className="rounded-lg border border-[#e5e5e5] bg-white overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead>CNPJ</TableHead>
                  <TableHead>Plano</TableHead>
                  <TableHead>Vagas no mês</TableHead>
                  <TableHead>Ciclo até</TableHead>
                  <TableHead>Cortesia</TableHead>
                  <TableHead>Teste vaga fixa</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && (
                  <TableRow>
                    <TableCell colSpan={columns} className="text-center py-10 text-neutral-500">
                      <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                      Carregando…
                    </TableCell>
                  </TableRow>
                )}

                {isError && rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={columns} className="py-10 text-center text-neutral-600">
                      <p role="alert">Não conseguimos carregar as empresas.</p>
                      <Button variant="outline" className="mt-3 h-11 sm:h-9" onClick={() => refetch()}>
                        Tentar de novo
                      </Button>
                    </TableCell>
                  </TableRow>
                )}

                {!isLoading && !isError && rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={columns} className="text-center py-10 text-neutral-500">
                      Nenhuma empresa encontrada.
                    </TableCell>
                  </TableRow>
                )}

                {rows.map((row) => (
                  <TableRow key={row.storeId}>
                    <TableCell className="font-medium">
                      {/* Nome fantasia na frente (o mesmo de Empresas, Vagas e Pipeline);
                          o nome da loja embaixo só quando é outro. */}
                      <StoreName row={row} />
                    </TableCell>
                    <TableCell className="tabular-nums text-neutral-600">{fmtCnpj(row.cnpj)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <PlanBadge code={row.planCode} offer={row} />
                        {row.scheduledPlanCode && (
                          <span className="text-xs text-neutral-500">
                            → {codeName(row.scheduledPlanCode, offers.data?.offers)}
                          </span>
                        )}
                        {row.feeWaiver && (
                          <Badge variant="success" className="tabular-nums" title="Semana sem taxa: vale para turnos até essa data">
                            {waiverBadgeLabel(row.feeWaiver)}
                          </Badge>
                        )}
                      </div>
                      {/* Junto do plano: em coluna própria a lista passava de 1280 px e cortava "Gerenciar". */}
                      {novaActive && (
                        <p className="mt-1 whitespace-nowrap text-xs text-neutral-500">{priceTableLabel(row)}</p>
                      )}
                    </TableCell>
                    <TableCell>
                      <QuotaCellView row={row} />
                    </TableCell>
                    <TableCell className="tabular-nums text-neutral-600">
                      {fmtDate(row.currentPeriodEnd)}
                    </TableCell>
                    <TableCell>
                      {row.underCourtesy ? (
                        <Badge variant="success">até {fmtDate(row.courtesyUntil)}</Badge>
                      ) : (
                        <span className="text-neutral-400">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <FixedJobTrialCell trial={row.fixedJobTrial} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => setSelected(row)}>
                        Gerenciar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between mt-4 text-sm text-neutral-600">
              <span>
                {meta.total} empresa(s) · página {meta.page} de {meta.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Anterior
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Próxima
                </Button>
              </div>
            </div>
          )}

        </TabsContent>
      </Tabs>

      <ManageDialog row={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

/** Painel de gestão de uma empresa: plano, cortesia, ciclo, cota e histórico. */
function ManageDialog({ row, onClose }: { row: SubscriptionRow | null; onClose: () => void }) {
  // Só planos ativos para atribuir (o Básico ficou inativo em 22/10/2026). O
  // rótulo do plano atual e a trilha continuam mostrando o Básico.
  const activePlans = useActivePlanCodes();
  const planOptions = assignablePlanOptions(activePlans.data);
  const storeId = row?.storeId ?? null;
  const {
    data: detail,
    isLoading,
    isError: detailFailed,
    refetch: reloadDetail,
  } = useSubscriptionDetail(storeId);
  // Empresa da tabela nova: cortesia, ciclo, cota, preço combinado, Pix e cartão
  // por aqui são recusados pela API (contrato 02, 1.7). Somem, e nada é lido.
  const nova = isNovaStore(row) || isNovaStore(detail);
  const legacyStoreId = nova ? null : storeId;
  const offers = useOffers();
  // Preço desta empresa por plano: o Pix de troca mostra o valor que a API cobra.
  // Mesma consulta da seção "Preço combinado" (uma leitura só, no cache).
  const planPrices = usePlanPrices(legacyStoreId);
  // Pix da renovação (a mesma leitura do bloco "Renovar o plano atual por Pix"): os
  // avisos de estender, trocar direto e cortesia, e o sinal "pago adiantado".
  const renewal = useRenewalChargeRead(legacyStoreId);
  const { changePlan, courtesy, endCourtesy, extend, quota } = useSubscriptionMutations(storeId);

  const [courtesyMonths, setCourtesyMonths] = useState("1");
  const [courtesyPlan, setCourtesyPlan] = useState<PlanCode | "">("");
  const [courtesyNote, setCourtesyNote] = useState("");
  const [extendDays, setExtendDays] = useState("30");
  const [quotaDelta, setQuotaDelta] = useState("5");
  // Plano escolhido no select "Trocar de plano". Sem isto o select era
  // controlado só por `detail.plan.code` e VOLTAVA ao plano antigo até o
  // refetch chegar (parecia que a troca "fechava" sozinha). `null` = segue o
  // detalhe; volta a `null` quando a troca falha.
  const [pendingPlan, setPendingPlan] = useState<PlanCode | null>(null);
  // Tabela nova: a troca escolhida espera a confirmação (presa à loja em que foi pedida).
  const [asked, setAsked] = useState<{ storeId: string; planCode: PlanCode } | null>(null);
  const changingPlan = useRef(false);
  // Loja com cartão ligado (ou link do cartão esperando o cadastro): trocar de
  // plano, dar cortesia e estender o ciclo desligam o cartão, então pedem
  // confirmação com o aviso. Sem cartão, ou API sem o recurso: um clique, como antes.
  const { status: liveCard, loading: cardLoading } = useLiveCardStatus(legacyStoreId);
  const [cardGuarded, setCardGuarded] = useState<CardGuardedAction | null>(null);
  const guardCard = (title: string, run: () => void) => {
    if (liveCard) setCardGuarded({ title, run });
    else run();
  };
  // O cartão deixou de estar ligado com a confirmação aberta: fecha, sem rodar.
  // Assim ela também não reabre sozinha se um cartão for ligado depois.
  if (cardGuarded && !liveCard) setCardGuarded(null);

  if (!row) return null;

  const sub = detail?.subscription ?? null;
  const underCourtesy = !!sub?.courtesyUntil && new Date(sub.courtesyUntil) > new Date();
  // `null` = API sem a rota (404) ou ainda sem resposta: nenhum aviso, igual a antes.
  // Os avisos de R11, R13 e R16 só valem com a API que tem a rota: se a imagem da
  // API voltar, eles somem em vez de mentir.
  const renewalApi = renewal.data ?? null;
  const liveRenewal = renewalApi?.live ?? null;
  const paidAhead = renewalApi
    ? paidAheadUntil({
        currentPeriodStart: sub?.currentPeriodStart,
        currentPeriodEnd: sub?.currentPeriodEnd,
        renewals: renewalApi.recent,
      })
    : null;
  // A queda para o Grátis no fim da cortesia vale também com a API antiga; só o
  // caminho do "Gerar Pix…" depende da rota nova. Espera a leitura para não trocar
  // o texto na frente de quem lê.
  const courtesyNotice =
    detail && !renewal.isPending
      ? courtesyEndNotice({
          planCode: detail.plan.code,
          currentPeriodEnd: sub?.currentPeriodEnd,
          courtesyUntil: sub?.courtesyUntil,
          scheduledPlanCode: sub?.scheduledPlanCode,
          cancelAtPeriodEnd: sub?.cancelAtPeriodEnd,
          adminPix: renewalApi !== null,
        })
      : null;
  // Preço desta empresa: `undefined` = ainda não chegou (nada aparece); `null` = API sem a rota.
  const storePrices = planPrices.data === undefined ? undefined : (planPrices.data?.prices ?? null);
  // 8.1.1: o preço cobrado do plano atual, debaixo do nome do plano.
  const planPriceLine = detail
    ? currentPlanPriceLine({
        planCode: detail.plan.code,
        catalogPriceInCents: detail.plan.monthlyPriceInCents,
        storePrices,
        display: detail.display,
      })
    : null;
  const busy =
    changePlan.isPending ||
    courtesy.isPending ||
    endCourtesy.isPending ||
    extend.isPending ||
    quota.isPending;
  // As três ações que desligam o cartão esperam a primeira leitura do cartão.
  const cardBusy = busy || cardLoading;
  const cycle = detail ? cycleView(detail, detail.quota) : null;
  const novaOptions = offerPlanOptions(offers.data?.offers);
  const novaCurrent = detail?.publicPlanCode ?? row.publicPlanCode ?? "";
  // Pedir o plano de hoje é desfazer: sem troca agendada, não há o que confirmar.
  const scheduledPlan = sub?.scheduledPlanCode ?? null;
  const chosenPlan = asked?.storeId === row.storeId ? asked.planCode : null;
  const undoing = chosenPlan === novaCurrent;
  const askedPlan = undoing && !scheduledPlan ? null : chosenPlan;
  // Trava do toque duplo: `isPending` só muda no próximo desenho da tela.
  const sendPlanChange = (
    vars: { planCode: PlanCode; immediate?: boolean; reason?: string; undo?: boolean },
    onSuccess?: () => void,
    onRefused?: (message: string, ofReason: boolean) => void,
  ) => {
    if (changingPlan.current) return;
    changingPlan.current = true;
    setPendingPlan(vars.planCode);
    changePlan.mutate(
      { storeId: row.storeId, ...vars },
      {
        onSuccess,
        // 400 é o corpo recusado (o motivo); o resto não é erro do campo.
        onError: (e) =>
          onRefused?.(
            getAxiosErrorMessage(e, "Erro ao alterar o plano."),
            axios.isAxiosError(e) && e.response?.status === 400,
          ),
        onSettled: () => {
          changingPlan.current = false;
          setPendingPlan(null);
        },
      },
    );
  };

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{storeDisplayName(row).primary}</DialogTitle>
          <DialogDescription>
            {storeDisplayName(row).secondary && `Loja cadastrada como ${storeDisplayName(row).secondary} · `}
            {fmtCnpj(row.cnpj)} · {row.organizationName}
          </DialogDescription>
        </DialogHeader>

        {isLoading && (
          <p className="py-8 text-center text-neutral-500">
            <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
            Carregando…
          </p>
        )}

        {detailFailed && !detail && (
          <div role="alert" className="space-y-3 py-8 text-center">
            <p className="text-neutral-700">Não conseguimos carregar os dados desta empresa.</p>
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => reloadDetail()}>
              Tentar de novo
            </Button>
          </div>
        )}

        {!isLoading && detail && (
          <div className="space-y-6">
            {/* ── Situação atual ─────────────────────────────────── */}
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-neutral-50 p-4">
              <div className="min-w-0">
                <p className="text-xs text-neutral-500">Plano</p>
                <p className="font-medium break-words">
                  {planName(detail.plan.code, { display: detail.display, name: detail.plan.name })}
                </p>
                {planPriceLine && (
                  <p className="text-xs text-neutral-600 tabular-nums break-words">{planPriceLine}</p>
                )}
              </div>
              {/* Na tabela nova a taxa é uma frase: linha inteira, abaixo de "Plano" e "Ciclo até". */}
              <div className={nova ? "order-1 col-span-2 min-w-0 sm:col-span-4" : "min-w-0"}>
                <p className="text-xs text-neutral-500">Taxa</p>
                <p className="font-medium tabular-nums break-words">
                  {feeCellText({
                    nominalPercent: detail.plan.serviceFeePercent,
                    effectivePercent: detail.effectiveFeePercent,
                    feeWaiver: detail.feeWaiver?.active,
                    priceTable: detail.priceTable,
                    publicPlanCode: detail.publicPlanCode,
                    display: detail.display,
                  })}
                </p>
              </div>
              {cycle?.kind === "legacy" && (
                <div>
                  <p className="text-xs text-neutral-500">Cota do mês</p>
                  <p className="font-medium tabular-nums">{quotaSummary(detail.quota)}</p>
                </div>
              )}
              <div>
                <p className="text-xs text-neutral-500">Ciclo até</p>
                <p className="font-medium tabular-nums">{fmtDate(sub?.currentPeriodEnd ?? null)}</p>
              </div>
              {cycle && cycle.kind !== "legacy" && (
                <div className="order-2 col-span-2 min-w-0 border-t border-neutral-200 pt-3 sm:col-span-4">
                  <p className="text-xs text-neutral-500">Contratações no ciclo</p>
                  {cycle.kind === "missing" ? (
                    <p className="text-sm text-neutral-600">{CYCLE_UNAVAILABLE}</p>
                  ) : (
                    <div className="tabular-nums break-words">
                      <p className="font-medium">{cycle.cycle.label}</p>
                      {cycle.cycle.detail && (
                        <p className="text-sm text-neutral-600">{cycle.cycle.detail}</p>
                      )}
                      {cycle.cycle.extrasLabel && (
                        <p className="text-sm text-neutral-600">{cycle.cycle.extrasLabel}</p>
                      )}
                      <p className="mt-1 text-xs text-neutral-500">{cycle.cycle.calc}</p>
                    </div>
                  )}
                </div>
              )}
            </section>

            {nova && (
              <p role="note" className="rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">
                Cortesia, estender o ciclo, ajuste de cota, preço combinado, Pix e cartão por aqui
                não valem para empresa da tabela nova.
              </p>
            )}

            {underCourtesy && !nova && (
              <div className="flex items-start justify-between gap-4 rounded-lg border border-green-200 bg-green-50 p-4">
                <div>
                  <p className="font-medium text-green-900 flex items-center gap-2">
                    <Gift className="w-4 h-4" />
                    Em cortesia até {fmtDate(sub!.courtesyUntil)}
                  </p>
                  <p className="text-sm text-green-800 mt-1">
                    {sub?.courtesyReason || "Sem motivo registrado."} O plano está liberado e a
                    cobrança fica suspensa até essa data.
                  </p>
                  {courtesyNotice && (
                    <p className="text-sm font-medium text-green-900 mt-2 break-words">
                      {courtesyNotice.text}
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => endCourtesy.mutate({ storeId: row.storeId })}
                >
                  <X className="w-4 h-4 mr-1" />
                  Encerrar
                </Button>
              </div>
            )}

            {/* ── Cortesia ───────────────────────────────────────── */}
            {!nova && (
              <section className="space-y-3">
                <h3 className="font-medium flex items-center gap-2">
                  <Gift className="w-4 h-4 text-[#eca826]" />
                  Liberar cortesia
                </h3>
                <p className="text-sm text-neutral-600">
                  A empresa passa a usar o plano de verdade — taxa menor, cota maior, tudo liberado —
                  e não é cobrada até o fim do prazo. Para só tirar a taxa por alguns dias, use Redes &gt; Dar
                  semana sem taxa: não troca o plano nem cria grupo VIP. Por enquanto, dar à mão vale só para lojas de rede.
                  Para toda empresa nova ganhar dias sem taxa no cadastro, ligue em{" "}
                  <Link href="/configuracoes/regras?grupo=taxa" className="font-medium text-[#1d1d1b] underline underline-offset-2">
                    Configurações › Regras › Taxa e bônus
                  </Link>{" "}
                  (Dias sem taxa para empresa nova).
                </p>
                <p className="text-sm text-neutral-600">
                  Quando a cortesia acabar, a empresa volta ao Grátis se ninguém gerar o Pix da
                  renovação. Esse Pix só pode ser gerado depois de encerrar a cortesia.
                </p>
                <InfoNotice
                  text={
                    paidAhead
                      ? paidAheadCourtesyText({ until: paidAhead, courtesyUntil: sub?.courtesyUntil })
                      : null
                  }
                />
                <FormNotice text={renewalPixCancelWarning({ live: liveRenewal, form: "COURTESY" })} />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <Label>Plano</Label>
                    {/* Pílulas, não <select>: o popup nativo abria e fechava na
                       hora em alguns ambientes (relato de 09/09/2026). */}
                    <ChoicePills<PlanCode | "">
                      aria-label="Plano da cortesia"
                      className="mt-1"
                      options={[{ value: "", label: "Manter o atual" }, ...planOptions]}
                      value={courtesyPlan}
                      onChange={setCourtesyPlan}
                    />
                  </div>
                  <div>
                    <Label htmlFor="c-meses">Meses</Label>
                    <Input
                      id="c-meses"
                      type="number"
                      min={1}
                      max={24}
                      value={courtesyMonths}
                      onChange={(e) => setCourtesyMonths(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <Label htmlFor="c-motivo">Motivo</Label>
                    <Input
                      id="c-motivo"
                      value={courtesyNote}
                      onChange={(e) => setCourtesyNote(e.target.value)}
                      placeholder="Ex.: fechamento"
                    />
                  </div>
                </div>
                <Button
                  disabled={cardBusy || !Number(courtesyMonths)}
                  onClick={() =>
                    guardCard(`Liberar ${courtesyMonths} mês(es) de cortesia?`, () =>
                      courtesy.mutate({
                        storeId: row.storeId,
                        months: Number(courtesyMonths),
                        ...(courtesyPlan ? { planCode: courtesyPlan } : {}),
                        ...(courtesyNote.trim() ? { note: courtesyNote.trim() } : {}),
                      }),
                    )
                  }
                >
                  {courtesy.isPending ? (
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  ) : (
                    <Gift className="w-4 h-4 mr-1" />
                  )}
                  Liberar {courtesyMonths || "0"} mês(es) grátis
                </Button>
              </section>
            )}

            {/* ── Teste de vaga fixa (CLT) ───────────────────────── */}
            <FixedJobTrialSection
              key={row.storeId}
              storeId={row.storeId}
              planCode={detail.plan.code}
              trial={detail.fixedJobTrial}
            />

            {/* ── Preço combinado (valor próprio desta empresa por plano) ── */}
            {!nova && (
              <PlanPriceSection
                key={`price-${row.storeId}`}
                storeId={row.storeId}
                currentPlan={detail.plan}
                courtesyUntil={sub?.courtesyUntil ?? null}
              />
            )}

            {/* ── Plano, ciclo e cota ────────────────────────────── */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-5 border-t border-neutral-200 pt-5">
              <div className="space-y-2">
                <h3 className="font-medium flex items-center gap-2">
                  <BadgePercent className="w-4 h-4 text-neutral-500" />
                  Trocar de plano
                </h3>
                {nova ? (
                  <>
                    <p className="text-sm text-neutral-600">
                      A troca não gera Pix. Você confirma e diz o motivo; ao descer, dá para deixar para o fim do ciclo.
                    </p>
                    {scheduledPlan && novaCurrent && (
                      <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
                        <p className="text-amber-900">
                          Troca agendada para {codeName(scheduledPlan, offers.data?.offers)} em{" "}
                          {formatInstantDate(sub?.currentPeriodEnd ?? "")}.
                        </p>
                        <Button
                          variant="outline"
                          className="h-11 sm:h-9"
                          disabled={busy}
                          onClick={() => setAsked({ storeId: row.storeId, planCode: novaCurrent })}
                        >
                          Desfazer a troca agendada
                        </Button>
                      </div>
                    )}
                    {offers.isPending ? (
                      <p className="text-sm text-neutral-500">Carregando os planos…</p>
                    ) : novaOptions.length === 0 ? (
                      <p className="text-sm text-neutral-600">
                        Não conseguimos ler os planos da tabela nova. A troca fica indisponível.
                      </p>
                    ) : (
                      <ChoicePills<PlanCode>
                        aria-label="Trocar de plano"
                        options={novaOptions}
                        value={askedPlan ?? pendingPlan ?? novaCurrent}
                        disabled={busy}
                        onChange={(planCode) =>
                          setAsked(planCode === novaCurrent ? null : { storeId: row.storeId, planCode })
                        }
                      />
                    )}
                    {askedPlan && (
                      <OfferChangeConfirm
                        key={row.storeId}
                        planCode={askedPlan}
                        planLabel={codeName(askedPlan, offers.data?.offers)}
                        upgrade={isUpgrade(novaCurrent, askedPlan)}
                        undo={undoing}
                        busy={busy}
                        onCancel={() => setAsked(null)}
                        onConfirm={(immediate, reason, onRefused) =>
                          sendPlanChange(
                            { planCode: askedPlan, immediate, reason, undo: undoing },
                            () => setAsked(null),
                            onRefused,
                          )
                        }
                      />
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-sm text-neutral-600">
                      Vale na hora, sem cobrança. Se houver Pix em aberto, ele é cancelado.
                    </p>
                    <InfoNotice text={paidAhead ? paidAheadDirectChangeText(paidAhead) : null} />
                    <FormNotice
                      text={renewalPixCancelWarning({ live: liveRenewal, form: "CHANGE_PLAN" })}
                    />
                    <ChoicePills<PlanCode>
                      aria-label="Trocar de plano"
                      options={planOptions}
                      value={pendingPlan ?? detail.plan.code}
                      disabled={cardBusy}
                      onChange={(planCode) =>
                        guardCard(`Trocar o plano para ${planName(planCode)}?`, () =>
                          sendPlanChange({ planCode }),
                        )
                      }
                    />
                  </>
                )}
              </div>

              {/* Cobrar por Pix: opcional, o plano só muda quando o pagamento cair. No celular
                  fica logo abaixo de "Trocar de plano"; no computador ocupa a largura toda,
                  depois dos blocos de sempre (que não saem do lugar). */}
              {!nova && (
                <>
                  <PlanPixSection
                    key={row.storeId}
                    className="sm:order-last sm:col-span-2"
                    storeId={row.storeId}
                    currentPlan={detail.plan}
                    courtesyUntil={sub?.courtesyUntil ?? null}
                    planPrices={planPrices}
                    paidAheadUntil={paidAhead}
                  />

                  {/* Pix do PRÓXIMO ciclo do plano atual (renovar). Logo depois do Pix de troca:
                      no celular, abaixo dele; no computador, também na largura toda. */}
                  <RenewalPixBlock
                    key={`renewal-${row.storeId}`}
                    className="sm:order-last sm:col-span-2"
                    storeId={row.storeId}
                    currentPeriodEnd={sub?.currentPeriodEnd ?? null}
                    courtesyNote={courtesyNotice?.short ?? null}
                  />

                  {/* Mensalidade no cartão: logo depois do Pix. API sem o recurso: não aparece. */}
                  <PlanCardSection
                    key={`card-${row.storeId}`}
                    className="sm:order-last sm:col-span-2"
                    storeId={row.storeId}
                    currentPlan={detail.plan}
                    courtesyUntil={sub?.courtesyUntil ?? null}
                    currentPeriodEnd={sub?.currentPeriodEnd ?? null}
                    planPrices={planPrices}
                  />

                  <div className="space-y-2">
                    <h3 className="font-medium flex items-center gap-2">
                      <CalendarPlus className="w-4 h-4 text-neutral-500" />
                      Estender o ciclo
                    </h3>
                    <p className="text-sm text-neutral-600">Empurra a data de virada.</p>
                    <FormNotice
                      text={renewalPixCancelWarning({
                        live: liveRenewal,
                        form: "EXTEND",
                        extendedEnd: extendedPeriodEnd(sub?.currentPeriodEnd, Number(extendDays)),
                        autoRenewal: renewalAutoEligible({
                          planCode: detail.plan.code,
                          courtesyUntil: sub?.courtesyUntil,
                          scheduledPlanCode: sub?.scheduledPlanCode,
                          cancelAtPeriodEnd: sub?.cancelAtPeriodEnd,
                        }),
                      })}
                    />
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        min={1}
                        max={365}
                        value={extendDays}
                        onChange={(e) => setExtendDays(e.target.value)}
                        aria-label="Dias de extensão"
                      />
                      <Button
                        variant="secondary"
                        disabled={cardBusy || !Number(extendDays)}
                        onClick={() =>
                          guardCard(`Estender o ciclo em ${extendDays} dias?`, () =>
                            extend.mutate({ storeId: row.storeId, days: Number(extendDays) }),
                          )
                        }
                      >
                        Estender
                      </Button>
                    </div>
                  </div>
                </>
              )}

              {!nova && canAdjustQuota(detail.quota) && (
              <div className="space-y-2 sm:col-span-2">
                <h3 className="font-medium flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-neutral-500" />
                  Ajustar a cota do mês
                </h3>
                <p className="text-sm text-neutral-600">
                  Libera vagas acima das {detail.quota?.limit} do mês, negociadas com o comercial.
                  Positivo libera, negativo desconta. Vale só para este mês e vira lançamento no
                  extrato.
                </p>
                <div className="flex gap-2 max-w-sm">
                  <Input
                    type="number"
                    value={quotaDelta}
                    onChange={(e) => setQuotaDelta(e.target.value)}
                    aria-label="Vagas a ajustar"
                  />
                  <Button
                    variant="secondary"
                    disabled={busy || !Number(quotaDelta)}
                    onClick={() =>
                      quota.mutate({ storeId: row.storeId, delta: Number(quotaDelta) })
                    }
                  >
                    Aplicar
                  </Button>
                </div>
              </div>
              )}
            </section>

            {nova && <OfferChangesSection key={`offers-${row.storeId}`} storeId={row.storeId} />}

            {/* ── Histórico ─────────────────────────────────────── */}
            <section className="border-t border-neutral-200 pt-5">
              <h3 className="font-medium mb-3">Histórico</h3>
              {detail.adminActions.length === 0 ? (
                <p className="text-sm text-neutral-500">Nenhuma ação registrada ainda.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {detail.adminActions.map((action) => (
                    <li
                      key={action.id}
                      className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-neutral-100 pb-2 last:border-0"
                    >
                      <span className="font-medium">
                        {ACTION_LABEL[action.action] ?? action.action}
                      </span>
                      {action.toPlanCode && (
                        <span className="text-neutral-600">
                          {action.fromPlanCode
                            ? `${codeName(action.fromPlanCode, offers.data?.offers)} → `
                            : ""}
                          {codeName(action.toPlanCode, offers.data?.offers)}
                        </span>
                      )}
                      {action.courtesyUntil && (
                        <span className="text-neutral-600">até {fmtDate(action.courtesyUntil)}</span>
                      )}
                      {action.note && <span className="text-neutral-500">· {action.note}</span>}
                      <span className="ml-auto text-neutral-400 tabular-nums">
                        {fmtDateTime(action.createdAt)}
                        {action.adminEmail ? ` · ${action.adminEmail}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>

        {liveCard && (
          <CardStopConfirmDialog
            action={cardGuarded}
            cardStatus={liveCard}
            onClose={() => setCardGuarded(null)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function StoreName({ row }: { row: { name: string; tradeName?: string | null } }) {
  const { primary, secondary } = storeDisplayName(row);
  return (
    <span className="flex min-w-0 flex-col">
      <span className="break-words">{primary}</span>
      {secondary && (
        <span className="break-words text-xs font-normal text-neutral-500" title="Nome dado à loja na criação">
          {secondary}
        </span>
      )}
    </span>
  );
}
