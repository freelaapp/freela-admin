"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Eye, LayoutGrid, Table2, Clock, Check, CheckCircle2, Loader2, Phone, Mail, XCircle, Link2, Copy, KeyRound, Search, Users, Bot, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { AccelerateVacancyBar } from "@/components/admin/vacancy/accelerate-vacancy-bar";
import { VacancyCandidacyList } from "@/components/admin/vacancy/vacancy-candidacy-list";
import {
  VacancyNowBlock,
  VacancyWhoWorksBlock,
  type WhoWorksProps,
} from "@/components/admin/vacancy/vacancy-operations-panel";
import { useVacancyOperations } from "@/modules/admin/application/use-vacancy-operations";
import {
  motivoSemDesvincular,
  type OpsContext,
} from "@/modules/admin/application/vacancy-operations-presentation";
import { faltaConfirmada } from "@/modules/admin/application/presence-presentation";
import { faltaConfirmadaNote } from "@/modules/admin/application/refund-presentation";
import { attendanceReviewHref } from "@/modules/admin/application/support-queue-presentation";
import { VacancyReservesSection } from "@/components/admin/vacancy/vacancy-reserves-section";
import { VacancyPreSelectionTabs, type AbaDaVaga } from "@/components/admin/vacancy/vacancy-preselection-panel";
import { VacancyLotLine } from "@/components/admin/vacancy/vacancy-lot-line";
import { CompatibleInviteSection } from "@/components/admin/vacancy/compatible-invite-section";
import {
  RotationReleaseHost,
  rowReleaseRequest,
  type RotationReleaseRequest,
} from "@/components/admin/vacancy/rotation-release-host";
import {
  releaseTargetOf422,
  releaseTargetOfRow,
  rotationLimitOf,
} from "@/modules/admin/application/rotation-presentation";
import { VacancyFeedbacksSection } from "@/components/admin/vacancy/vacancy-feedbacks-section";
import { VacancyPriceHistorySection } from "@/components/admin/vacancy/vacancy-price-history-section";
import { DataTable } from "@/components/shared/data-table";
import { ServiceDayBar } from "./_components/service-day-bar";
import { diaDoFiltro } from "./_components/service-day-filter";
import { ListRangeBar } from "./_components/list-range-bar";
import { VacancyBoard } from "./_components/vacancy-board";
import { VacancyActionsBlock } from "./_components/vacancy-actions-block";
import { whatsappLink } from "./_components/support-messages";
import { ArrivalSignalLine } from "@/components/admin/arrival-signal-line";
import { SupportAutoSettingsDialog } from "./_components/support-auto-settings-dialog";
import { VacancyDispatchCell } from "./_components/vacancy-dispatch-cell";
import { VacancyDocumentsCell } from "./_components/vacancy-documents-cell";
import { shortAddress } from "./_components/short-address";
import { vacancyIdFromSearch } from "./_components/vacancy-deep-link";
import {
  useResendVacancyGroupMessage,
  useSendVacancyStageMessage,
  useVacancyOutreach,
} from "@/modules/admin/application/use-vacancy-outreach";
import { GROUP_BROADCAST_STAGE } from "@/modules/admin/infrastructure/vacancy-outreach-api";
import type { OutreachStage } from "@/modules/admin/infrastructure/vacancy-outreach-api";
import { useQueryClient } from "@tanstack/react-query";
import { tickSupportActions } from "@/modules/admin/infrastructure/support-checklist-api";
import { resolveVacancyBucket, vagaNoFiltroDeEtapa, type VacancyBucket, textoSemPendente } from "./_components/vacancy-bucket";
import {
  displayVacancyStatus,
  findGroupBroadcastRecord,
  isRowNotBroadcast,
} from "./_components/vacancy-display-status";
import { NotBroadcastBadge } from "./_components/vacancy-not-broadcast";
import { GroupDispatchBadge } from "./_components/group-dispatch-badge";
import { VacancyGroupBroadcastsSection } from "./_components/vacancy-group-broadcasts-section";
import { grupos, SEGUNDOS_ENTRE_GRUPOS } from "@/modules/admin/domain/group-broadcast";
import { avisarErroDoReenvio } from "@/modules/admin/application/use-vacancy-group-broadcasts";
import { StatusBadge } from "@/components/shared/status-badge";
import { PresenceStageBadge } from "@/components/admin/vacancy/presence-stage-badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { repasseHeldOrReviewNotice } from "@/modules/admin/application/repasse-status-presentation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { OUTREACH_FAILED, ReadFailure } from "./_components/read-failure";
import { useAdminVacancies } from "@/modules/admin/application/use-admin-vacancies";
import { useAdminVacancyById, useFindAdminVacancy } from "@/modules/admin/application/use-admin-vacancy-by-id";
import {
  escopoDaLista,
  MIN_LETRAS_DA_BUSCA,
  textoDoRecorte,
} from "@/modules/admin/application/vacancy-list-scope";
import { useContractorContacts } from "@/modules/admin/application/use-contractor-contacts";
import { useAdminConsultants } from "@/modules/admin/application/use-admin-consultants";
import { useAuth } from "@/modules/auth/application/use-auth";
import { FichaLink } from "@/components/admin/records/ficha-link";
import { SupportAuthorizationDialog } from "@/app/(auth)/fila-do-suporte/_components/support-authorization-dialog";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import {
  useConfirmCandidacy,
  useReinstateCandidacy,
  useAcceptCandidacy,
  useRestoreCandidacy,
  useConfirmPrestartByPhone,
  useVacancyCandidacies,
} from "@/modules/admin/application/use-vacancy-candidacies";
import { useChooseFlow } from "@/modules/admin/application/use-choose-flow";
import { useVacancyReserves } from "@/modules/admin/application/use-vacancy-reserves";
import { useVacancyFeedbacks } from "@/modules/admin/application/use-vacancy-feedbacks";
import { useAdminCancelVacancy, useFinalizeVacancy, getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { useAdminRemoveCandidacy } from "@/modules/admin/application/use-admin-remove-candidacy";
import {
  cancelResultMessage,
  RefundTypeSelector,
} from "@/components/shared/refund-type-selector";
import { isVacancyCode, type VacancyItem, type RefundType } from "@/modules/admin/infrastructure/admin-api";
import { computeVacancyMoney } from "@/modules/admin/domain/vacancy-money";
import { isInvoicedVacancy } from "@/modules/admin/application/vacancy-documents-open";
import { formatCents } from "@/lib/money";
import { useCatalogRoles } from "@/modules/admin/application/use-admin-catalog";
import { formatCargo } from "@/modules/admin/application/use-export-providers";
import { IssueReportQueue } from "@/components/admin/vacancy/issue-report-queue";
import { IssueReportResolution } from "@/components/admin/vacancy/issue-report-resolution";
import { useOpenIssueReports } from "@/modules/admin/application/use-issue-reports";
import { formatVacancyDate, formatVacancyTime, formatInstantDateTime, vacancyDayISO } from "@/lib/date.utils";
import { serviceMs } from "@/lib/vacancy-clock";
import { VacancyClockNote, VacancyClockProvider } from "@/lib/vacancy-clock-context";
import { mapaHref } from "./_components/support-actions-revistas";

const formatDate = formatVacancyDate;
const formatTime = formatVacancyTime;


const PIX_KEY_TYPE_LABELS: Record<string, string> = {
  CPF: "CPF",
  CNPJ: "CNPJ",
  EMAIL: "E-mail",
  PHONE: "Telefone",
  EVP: "Chave aleatória",
  RANDOM: "Chave aleatória",
};

/** O aviso do "Colocar na vaga" (também perguntado no "Liberar e colocar"). */
function acceptConfirmText(nome: string): string {
  return `Colocar ${nome} nesta vaga?\n\nÉ o mesmo que a empresa aceitar: quando a vaga completa, os outros candidatos são dispensados, e a empresa é avisada para pagar.`;
}

function mapVacancyStatus(status: string) {
  switch (status) {
    case "OPEN": return "open" as const;
    case "CLOSED": return "filled" as const;
    case "CANCELLED": return "cancelled" as const;
    case "CANCELLED_BY_CONTRACTOR": return "cancelled" as const;
    default: return "open" as const;
  }
}

/**
 * Título do valor no detalhe da vaga (AD-0b; textos da UX 2026-10-22 §7). "Pagou"
 * só com o pagamento concluído: em 22/10 uma vaga Aberta da Coco Bambu Osasco, sem
 * pagamento, aparecia como "Contratante pagou à plataforma R$ 141,06".
 */
function contractorPaymentHeading(v: VacancyItem): string {
  // O serviço cancelado conta como cancelamento, menos na falta confirmada (ali o estorno é o da falta).
  const cancelada =
    mapVacancyStatus(v.status) === "cancelled" || (v.job?.status === "CANCELLED" && !faltaConfirmada(v.ops));
  if (isInvoicedVacancy(v.paymentMethod, v.nfseInvoice)) {
    // Faturada não pagou nada: o estorno é a cobrança saindo da fatura, nunca dinheiro "devolvido".
    if (v.paymentRefunded) {
      // No cancelamento pode ter saído só a metade: não dá para dizer que saiu da fatura.
      return cancelada
        ? "Fatura da empresa (houve estorno, veja o Financeiro)"
        : "Saiu da fatura da empresa";
    }
    if (v.paymentRefunded === undefined && faltaConfirmada(v.ops)) {
      return "Fatura da empresa (se houve estorno, saiu dela)";
    }
    return "Entra na fatura da empresa";
  }
  if (v.paymentStatus === "PAID") {
    // No cancelamento o estorno pode ser só a metade: não dá para dizer que o valor voltou.
    if (v.paymentRefunded) {
      return cancelada
        ? "Empresa pagou à plataforma (houve estorno, veja o Financeiro)"
        : "Empresa pagou à plataforma e o valor voltou";
    }
    // `PAID` vale também para o estornado. Na falta confirmada o dinheiro costuma voltar, mas nem sempre
    // (o repasse já era devido, ou o estorno falhou), e a API antiga não diz qual: o texto serve aos dois casos.
    return faltaConfirmada(v.ops)
      ? "Empresa pagou à plataforma (estorno, se houve, no Financeiro)"
      : "Empresa pagou à plataforma";
  }
  if (v.paymentStatus === "PENDING" || v.paymentStatus === "NONE") {
    return "Empresa vai pagar (quando escolher o freelancer)";
  }
  // API anterior ao campo: não afirma nem que pagou nem que vai pagar.
  return "Empresa paga à plataforma";
}

function mapVacancyToRow(v: VacancyItem) {
  const start = formatTime(v.startTime);
  const end = formatTime(v.endTime);
  const money = computeVacancyMoney(v);
  const bucket = resolveVacancyBucket(v);
  const status = mapVacancyStatus(v.status);
  return {
    id: v.id,
    empresa: v.contractorCompanyName || v.contractorName || "Sem nome",
    grandesRedes: v.isGrandesRedes === true,
    cidade: v.address || "N/A",
    cargo: v.serviceType,
    qtd: 1,
    candidatos: v.candidacyCount ?? 0,
    semPendente: textoSemPendente(v),
    preenchidas: v.status === "CLOSED" ? 1 : 0,
    // "Valor" = o que o contratante paga à plataforma (só o serviço; INSS é recolhido
    // à parte, fora da plataforma). Decomposta ou legado, é sempre o serviço (= base).
    valor: formatCents(money.contractorPaidCents),
    valorTitulo: contractorPaymentHeading(v),
    data: formatDate(v.date),
    // Quando a vaga foi PUBLICADA (≠ `data`, que é o dia do serviço).
    abertaEm: v.createdAt ? formatInstantDateTime(v.createdAt) : "—",
    horario: `${start} - ${end}`,
    status,
    // Vencida é só exibição (aberta no banco, horário já passou) — spec 2026-09-24 §C.
    statusExibido: displayVacancyStatus(status, bucket, faltaConfirmada(v.ops)),
    bucket,
    providerName: v.providerName ?? null,
    consultor: v.referringConsultant?.name ?? null,
    raw: v,
    money,
  };
}

type Row = ReturnType<typeof mapVacancyToRow>;

/** O período em que a tabela abre, e o quanto o "Carregar mais" recua. */
const DIAS_POR_VEZ = 30;

import { VacancyRoadmap, formatStepAt } from "./_components/vacancy-roadmap";
import { VacancyPayoutBlock } from "./_components/vacancy-payout-block";
import { CancellationSettlementPanel } from "./_components/cancellation-settlement-panel";
import {
  CancellationRulePicker,
  cancellationResultMessage,
  needsOverrideReason,
} from "@/components/shared/cancellation-rule-picker";
import { useCancellationPreview, useSettlementActions } from "@/modules/admin/application/use-cancellation";
import {
  parseCancellationSettlement,
  type CancelChoice,
} from "@/modules/admin/infrastructure/cancellation-settlement-api";
import { GrandesRedesBadge } from "@/components/shared/grandes-redes-badge";
import { useDebounced } from "@/modules/shared/application/use-debounced";
import { VacancyVipWindow } from "./_components/vacancy-vip-window";


export default function JobsPage() {
  // Área controlada por permissão; o filtro por consultor segue super-admin.
  const { user, isSuperAdmin, hasPermission } = useAuth();
  const { isChecking, allowed } = useAreaGuard("JOBS");
  const [selectedConsultantId, setSelectedConsultantId] = useState<string>("");
  // Modo Painel: as vagas em colunas por etapa, para acompanhar na TV. Fica na
  // mesma tela porque é a MESMA lista, só desenhada de outro jeito — separar em
  // outra rota duplicaria a classificação por etapa.
  // Reunião de 30/11: a tela ABRE no painel; a tabela fica no botão "Ver tabela".
  // A escolha não é guardada: recarregar volta ao painel.
  const [modoPainel, setModoPainel] = useState(true);
  const [autoSettingsOpen, setAutoSettingsOpen] = useState(false);
  // Avisos já enviados + disparo. Uma consulta para o painel inteiro.
  const enviarAviso = useSendVacancyStageMessage();
  // Reenvio do anúncio no grupo da cidade — o atalho da primeira ação da etapa
  // "aberta sem candidato" na área de trabalho do suporte.
  const reenviarNoGrupo = useResendVacancyGroupMessage();
  const queryClient = useQueryClient();
  const [avisandoId, setAvisandoId] = useState<string | null>(null);

  // Quando um disparo automático (reenviar no grupo / cobrar etapa) sai pelo
  // botão, a ação correspondente do checklist do suporte é ticada sozinha — o
  // painel passa a mostrar que ela já foi feita. Módulo fixo "bars-restaurants":
  // a área de trabalho só está ligada em Vagas Empresa. Falhar aqui não estraga
  // o disparo que já deu certo, então é silencioso.
  const marcarAcaoDoChecklist = async (vacancyId: string, actionId: string) => {
    try {
      await tickSupportActions(vacancyId, [actionId], "bars-restaurants", user?.name ?? undefined);
      await queryClient.invalidateQueries({ queryKey: ["admin", "support-checklist"] });
    } catch {
      /* silencioso de propósito */
    }
  };
  /** Dia do serviço: "ontem", "hoje", "amanha" ou "AAAA-MM-DD". "" = sem filtro. */
  const [filtroDia, setFiltroDia] = useState("");
  const dataFiltro = diaDoFiltro(filtroDia);
  /** Período da tabela, em dias para trás; `null` = todo o histórico. */
  const [diasDaTabela, setDiasDaTabela] = useState<number | null>(DIAS_POR_VEZ);
  const [busca, setBusca] = useState("");
  const buscaPedida = useDebounced(busca, 400);
  const escopo = escopoDaLista({ modoPainel, dia: dataFiltro, busca: buscaPedida, dias: diasDaTabela });
  const {
    data: vacancies,
    foraDoPeriodo = 0,
    trocandoRecorte = false,
    isLoading,
    isError,
    isFetching,
    refetch: recarregarVagas,
  } = useAdminVacancies(
    selectedConsultantId || undefined,
    // Só o painel repolla: ele fica aberto na TV sem ninguém para atualizar.
    modoPainel ? 60_000 : undefined,
    escopo,
  );
  // Dropdown de consultor é exclusivo do super-admin (mesma regra da tela de consultores).
  const { data: consultants } = useAdminConsultants();
  // Relatos de problema (F6) abertos — a fila do topo e o aviso dentro do modal.
  const { data: openReports } = useOpenIssueReports();
  const [statusFilter, setStatusFilter] = useState<"all" | VacancyBucket>("all");

  // Só o id: a linha do modal é relida da lista a cada render (ver `modalDetalhes`).
  const [modalDetalhesId, setModalDetalhesId] = useState<string | null>(null);
  // O formulário "Chamar suplente" da seção Suplentes, aberto também pelo "Chamar agora" do cartão.
  // Guarda DE QUAL vaga ele está aberto: outra vaga (ou o modal fechado) começa com ele fechado.
  const [formChamarVaga, setFormChamarVaga] = useState<string | null>(null);
  // Aba da coluna da direita ("Pré-seleção" ou "Histórico"): volta para "Pré-seleção" em outra vaga.
  const [abaDaVagaEstado, setAbaDaVaga] = useState<{ id: string | null; aba: AbaDaVaga }>({
    id: null,
    aba: "preselecao",
  });
  const abaDaVaga: AbaDaVaga = abaDaVagaEstado.id === modalDetalhesId ? abaDaVagaEstado.aba : "preselecao";
  const formChamarAberto = formChamarVaga !== null && formChamarVaga === modalDetalhesId;
  const setFormChamarAberto = (aberto: boolean) => setFormChamarVaga(aberto ? modalDetalhesId : null);
  const [modalBuscarId, setModalBuscarId] = useState(false);
  const [buscaIdInput, setBuscaIdInput] = useState("");
  const [abrindoVaga, setAbrindoVaga] = useState(false);
  const procurarVaga = useFindAdminVacancy();

  const {
    data: candidacies,
    isLoading: loadingCandidacies,
    isError: erroCandidatos,
    refetch: recarregarCandidatos,
  } = useVacancyCandidacies(modalDetalhesId);
  const confirmCandidacy = useConfirmCandidacy(modalDetalhesId);
  const reinstateCandidacy = useReinstateCandidacy(modalDetalhesId);
  const acceptCandidacy = useAcceptCandidacy(modalDetalhesId);
  // Rodízio (F3): "Liberar com motivo" e "Liberar e colocar" (o 422 do "Colocar na vaga").
  const [rotationRelease, setRotationRelease] = useState<RotationReleaseRequest | null>(null);
  // K9: o "Colocar na vaga" recusado com 422 SUPPORT_AUTHORIZATION_REQUIRED abre o diálogo de quem
  // da empresa autorizou (o mesmo "Aprovar em nome da empresa" dos suplentes) e reenvia com ele.
  const [acceptAuthorizing, setAcceptAuthorizing] = useState<{ candidacyId: string; nome: string } | null>(null);
  const restoreCandidacy = useRestoreCandidacy(modalDetalhesId);
  const confirmPrestart = useConfirmPrestartByPhone(modalDetalhesId);
  // "Escolher titular e suplentes" (Vagas Empresa): a marcação é dividida entre a barra e a lista.
  const chooseFlow = useChooseFlow(modalDetalhesId);
  // Os suplentes da vaga aberta (mesma consulta do bloco "Suplentes" e do "Escolher": o cache é
  // o mesmo, não sai pedido a mais). Com titular aceito, a lista de candidatos abre por eles.
  const {
    data: reservasDaVaga,
    isError: erroReservas,
    refetch: recarregarReservas,
  } = useVacancyReserves(modalDetalhesId);
  // Há suplente na lista da vaga aberta no modal (o "Desvincular" só abre daqui): o diálogo avisa
  // que, com a subida direta, quem já aceitou ser chamado assume na hora.
  // A lista do grupo de vagas iguais (`groupReserves`) também conta: a chamada pode subir quem está nela.
  const temSuplenteNaLista =
    (reservasDaVaga?.chosen ?? reservasDaVaga?.reserves ?? []).length > 0 ||
    (reservasDaVaga?.groupReserves?.length ?? 0) > 0;

  /** "Confirmar por telefone" da confirmação do dia (3 h antes). */
  async function handleConfirmPrestart(candidacyId: string, nome: string) {
    if (!window.confirm(`Você ligou para ${nome} e ele(a) disse que vai?`)) return;
    try {
      const res = await confirmPrestart.mutateAsync(candidacyId);
      if (res.status === "already_confirmed") {
        toast.info(`${nome} já tinha confirmado.`);
        return;
      }
      toast.success(
        res.late
          ? `${nome} confirmado(a). A empresa foi avisada de que vai.`
          : `${nome} confirmado(a) pelo painel.`,
      );
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível confirmar."));
    }
  }

  /**
   * Coloca na vaga um candidato PENDENTE, no lugar do contratante. É o mesmo
   * aceite do cliente, então o aviso diz o que vai acontecer com os outros
   * candidatos e com o pagamento antes de o operador confirmar.
   */
  async function handleAcceptCandidacy(candidacyId: string, nome: string) {
    if (!window.confirm(acceptConfirmText(nome))) {
      return;
    }
    try {
      await acceptCandidacy.mutateAsync(candidacyId);
      toast.success(`${nome} foi colocado(a) na vaga. A empresa foi avisada.`);
    } catch (err) {
      const api = apiErrorOf(err);
      if (api.status === 422 && api.code === "SUPPORT_AUTHORIZATION_REQUIRED") {
        // Nada foi aceito. O diálogo pede quem da empresa autorizou e refaz o mesmo aceite.
        setAcceptAuthorizing({ candidacyId, nome });
        return;
      }
      // Limite de turnos (F3): o 422 traz `details.release`; abre o diálogo de liberação, que cria a
      // liberação e refaz o aceite ("Liberar e colocar").
      const limit = rotationLimitOf(err);
      const group = candidacies?.find((c) => c.id === candidacyId)?.rotation?.employerGroup;
      const request = limit ? releaseTargetOf422(limit.details, nome, group) : null;
      if (request) {
        toast.error(limit?.message ?? "Chegou ao limite de turnos com esta empresa.");
        setRotationRelease({
          ...request,
          place: async () => {
            await acceptCandidacy.mutateAsync(candidacyId);
            toast.success(`${nome} foi colocado(a) na vaga. A empresa foi avisada.`);
          },
        });
        return;
      }
      toast.error(getAxiosErrorMessage(err, "Não foi possível colocar na vaga."));
    }
  }

  /**
   * "Voltar para candidatos": recusado ou não selecionado volta a PENDENTE. Não
   * aprova ninguém — o aviso diz isso, para o operador não achar que já colocou.
   */
  async function handleRestoreCandidacy(candidacyId: string, nome: string) {
    if (
      !window.confirm(
        `Voltar ${nome} para a lista de candidatos?\n\nEla volta como pendente. Para colocá-la na vaga, use "Colocar na vaga" depois.`,
      )
    ) {
      return;
    }
    try {
      await restoreCandidacy.mutateAsync(candidacyId);
      toast.success(`${nome} voltou para a lista de candidatos.`);
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível voltar para a lista."));
    }
  }

  /** Devolve a vaga a quem foi desalocado por não confirmar; confirma a presença junto. */
  async function handleReinstateCandidacy(candidacyId: string, nome: string) {
    if (
      !window.confirm(
        `Recolocar ${nome} nesta vaga?\n\nA vaga volta a ficar preenchida por ela e a presença é confirmada pelo painel. Use depois de falar com a pessoa.`,
      )
    ) {
      return;
    }
    try {
      await reinstateCandidacy.mutateAsync(candidacyId);
      toast.success(`${nome} recolocada na vaga, com presença confirmada.`);
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível recolocar."));
    }
  }

  /**
   * Confirma a presença no lugar do freelancer.
   *
   * A mensagem separa "confirmei agora" de "já estava confirmada": sem isso, o
   * operador que clica numa candidatura já confirmada acha que foi ele quem
   * resolveu, e o motivo real do problema continua lá.
   */
  async function handleConfirmCandidacy(candidacyId: string, nome: string) {
    try {
      const res = await confirmCandidacy.mutateAsync(candidacyId);
      if (res.status === "already_confirmed") {
        toast.info(`${nome} já havia confirmado presença.`);
        return;
      }
      toast.success(`Presença de ${nome} confirmada pelo painel.`);
    } catch (e) {
      const err = e as { response?: { data?: { error?: { message?: string } } } };
      toast.error(
        err.response?.data?.error?.message ??
          "Não foi possível confirmar. A candidatura precisa estar aceita.",
      );
    }
  }


  const { data: feedbacks, isLoading: loadingFeedbacks } = useVacancyFeedbacks(modalDetalhesId);
  // Cargo pelo NOME do catálogo ("lavagem-de-loucas" → "Lavagem de Louças"),
  // como em Vagas — Casa; sem catálogo, o slug com maiúsculas.
  const { data: catalogRoles } = useCatalogRoles();
  const roleNameBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const role of catalogRoles ?? []) {
      map.set(role.slug, role.name);
      for (const alias of role.aliases ?? []) map.set(alias, role.name);
    }
    return map;
  }, [catalogRoles]);
  const cargoLabel = (slug: string) => roleNameBySlug.get(slug) ?? formatCargo(slug);

  const [cancelTarget, setCancelTarget] = useState<Row | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  // Cancelamento pela regra das 3 horas (só com a chave na API): a prévia manda; sem ela (404), o
  // diálogo é o de hoje. `null` = a pessoa ainda não escolheu: vale "pela regra" com prévia, "Integral" sem.
  const [cancelChoice, setCancelChoice] = useState<CancelChoice | null>(null);
  const [cancelOverrideReason, setCancelOverrideReason] = useState("");
  const cancelPreview = useCancellationPreview(cancelTarget?.raw.id);
  const cancelRulePreview = cancelPreview.data ?? null;
  // Serviço já começado: a regra não vale e não há valor pré-marcado como "recomendado".
  const cancelEffectiveChoice: CancelChoice =
    cancelChoice ?? (cancelRulePreview ? (cancelRulePreview.ruleApplies ? "RULE" : "PARTIAL_50") : "FULL");
  const cancelRefundType: RefundType = cancelEffectiveChoice === "RULE" ? "FULL" : cancelEffectiveChoice;
  const resetCancelChoice = () => {
    setCancelChoice(null);
    setCancelOverrideReason("");
  };
  const settlementActions = useSettlementActions();
  const cancelMutation = useAdminCancelVacancy();
  const finalizeMutation = useFinalizeVacancy();

  const [removeTarget, setRemoveTarget] = useState<{
    vacancyId: string;
    candidacyId: string;
    providerName: string;
    /** 409 CANDIDACY_CHANGED: a situação mudou; o diálogo fica aberto só para dizer isso. */
    changed?: boolean;
  } | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const removeCandidacyMutation = useAdminRemoveCandidacy();

  const allRows: Row[] = vacancies?.map(mapVacancyToRow) ?? [];

  // O modal "Detalhes da vaga" mostra a linha ATUAL da lista, não uma cópia de
  // quando abriu: depois de desvincular A e colocar B, a lista recarrega e o
  // modal passa a mostrar B (e a chave Pix de B). Guardar a linha inteira no
  // estado deixava o modal mostrando A até fechar e abrir de novo.
  const linhaDoModal = modalDetalhesId ? allRows.find((r) => r.id === modalDetalhesId) : undefined;
  // Quando ela sai da lista com o modal aberto, a última linha segura o modal até a avulsa chegar:
  // desmontá-lo apagaria o que está sendo digitado nele.
  const ultimaDoModal = useRef<VacancyItem | undefined>(undefined);
  useEffect(() => {
    if (linhaDoModal) ultimaDoModal.current = linhaDoModal.raw;
  });
  // A lista tem só o período da tela: a vaga de fora dele (link de outra tela, busca por ID, ou a
  // que saiu do recorte com o modal aberto) é lida sozinha.
  const vagaAvulsa = useAdminVacancyById(
    modalDetalhesId && vacancies && !linhaDoModal ? modalDetalhesId : null,
    ultimaDoModal.current,
  );
  const modalDetalhes = linhaDoModal ?? (vagaAvulsa.data ? mapVacancyToRow(vagaAvulsa.data) : null);
  // Só os avisos das vagas da tela (e da aberta no modal).
  const {
    enviados: avisosEnviados,
    registros: registrosDisparo,
    respondidas: avisosRespondidos,
    falhou: avisosFalharam,
    refetch: relerAvisos,
  } = useVacancyOutreach([...allRows.map((r) => r.id), ...(modalDetalhes ? [modalDetalhes.id] : [])]);
  // Contato e cobrança só das empresas das vagas que estão na tela (e da aberta no modal).
  const contatos = useContractorContacts([
    ...allRows.map((r) => r.raw.contractorId),
    modalDetalhes?.raw.contractorId,
  ]);
  const { contactOf } = contatos;
  // Sem o contato por falta de resposta não é o mesmo que empresa sem telefone.
  const telefonePendente = (contractorId: string | null | undefined) => {
    if (!contractorId || contactOf(contractorId)) return null;
    if (contatos.isLoading) return "buscando" as const;
    return contatos.isError ? ("indisponivel" as const) : null;
  };
  const telefoneDoModal = telefonePendente(modalDetalhes?.raw.contractorId);
  // A vaga não existe mais (nem na lista, nem sozinha): fecha o modal em vez de deixá-lo reabrir
  // sozinho quando ela voltar.
  const vagaDoModalSumiu =
    !!modalDetalhesId && !!vacancies && !modalDetalhes && (vagaAvulsa.isFetched || vagaAvulsa.isError);
  useEffect(() => {
    if (vagaDoModalSumiu) setModalDetalhesId(null);
  }, [vagaDoModalSumiu]);

  // Modo operacional do detalhe (lote da reunião de 30/11, telas.md a.1): só quando a lista trouxe
  // o bloco `ops` (chave ADMIN_VACANCY_OPS_ENABLED na API), a vaga não está cancelada e já tem
  // titular aceito ou serviço. Sem o bloco, o modal é o de hoje e nenhum pedido novo sai.
  const opsDaVaga = modalDetalhes?.raw.ops ?? null;
  const titularAceito = candidacies?.find((c) => c.status === "ACCEPTED") ?? null;
  const modoOperacional =
    !!modalDetalhes &&
    !!opsDaVaga &&
    modalDetalhes.bucket !== "cancelled" &&
    (modalDetalhes.raw.status === "CLOSED" || !!titularAceito || !!modalDetalhes.raw.job);
  const operacoes = useVacancyOperations(modalDetalhesId, modoOperacional);
  const detalheOperacional = operacoes.data ?? null;
  const opsCtx: OpsContext | null =
    modoOperacional && modalDetalhes && opsDaVaga
      ? {
          now: new Date(),
          shift: {
            startTime: modalDetalhes.raw.startTime,
            endTime: modalDetalhes.raw.endTime,
            tzShiftMinutes: modalDetalhes.raw.tzShiftMinutes,
          },
          tzShiftMinutes: modalDetalhes.raw.tzShiftMinutes,
          nome:
            titularAceito?.providerName ??
            detalheOperacional?.principal?.name ??
            modalDetalhes.providerName ??
            null,
          ops: detalheOperacional ?? opsDaVaga,
          operations: detalheOperacional,
          confirmedAt:
            titularAceito?.confirmedAt ??
            detalheOperacional?.principal?.confirmedAt ??
            opsDaVaga.providerConfirmedAt ??
            null,
          paymentStatus: modalDetalhes.raw.paymentStatus,
          reviewHref: attendanceReviewHref({
            jobId: detalheOperacional?.jobId ?? modalDetalhes.raw.job?.id ?? null,
          }),
          // Vaga aberta com serviço e sem candidatura aceita: o titular saiu depois do pagamento
          // (a remoção reabre a vaga e não cancela o serviço). Revisão ADM-2.
          semTitular:
            modalDetalhes.raw.status === "OPEN" && !titularAceito && !detalheOperacional?.principal,
        }
      : null;

  // Falta confirmada, pela mesma leitura do bloco "Agora": não há o que finalizar (o "Finalizar e
  // pagar" gravava um pagamento que falhou, de valor zero) nem vaga a cancelar.
  const faltaNaVaga = faltaConfirmada(detalheOperacional ?? opsDaVaga);

  // "Cancelar Vaga" (aberto sempre com a vaga do modal): o aviso só manda usar o "Desvincular da
  // vaga" quando ele existe e vale, com a mesma regra do botão (titular aceito e a API não recusa).
  const podeSoDesvincular =
    !!modalDetalhes &&
    cancelTarget?.id === modalDetalhes.id &&
    !!titularAceito &&
    motivoSemDesvincular(modalDetalhes.raw.job?.status, opsCtx) === null;

  // Recorte por DIA DO SERVIÇO. Vem antes do filtro de etapa de propósito: com
  // uma data escolhida, os contadores dos chips passam a ser os daquele dia —
  // "aguardando pagamento (3)" tem que ser 3 naquela data, não 3 no histórico.
  const rowsNoDia = dataFiltro
    ? allRows.filter((r) => vacancyDayISO(r.raw.date) === dataFiltro)
    : allRows;

  const rows =
    statusFilter === "all"
      ? rowsNoDia
      : rowsNoDia.filter((r) => vagaNoFiltroDeEtapa(r.bucket, statusFilter));
  // Uma passada só para os contadores dos chips: são nove etapas, e varrer a
  // lista inteira uma vez por chip custa caro numa base de centenas de vagas.
  const contagemPorBucket = rowsNoDia.reduce<Partial<Record<VacancyBucket, number>>>(
    (acc, r) => {
      acc[r.bucket] = (acc[r.bucket] ?? 0) + 1;
      return acc;
    },
    {},
  );
  const contar = (bucket: VacancyBucket) => contagemPorBucket[bucket] ?? 0;
  // Alguma vaga veio com o bloco operacional (chave `ADMIN_VACANCY_OPS_ENABLED` da API): só aí
  // existe a etapa "Turno acabou · falta confirmar" (lote de 01/12, item 1).
  // O chip escolhido não some quando o recorte novo não traz nenhuma.
  const comBlocoOperacional =
    allRows.some((r) => !!r.raw.ops) || statusFilter === "awaitingAttendance";
  // Enquanto o recorte novo carrega, a tela ainda tem as vagas do anterior: número nenhum é afirmado.
  const atualizando = trocandoRecorte || (!modoPainel && busca.trim() !== buscaPedida.trim());
  const n = (total: number) => (atualizando ? "…" : total);
  const recorte = textoDoRecorte(escopo, (escopo.modo === "dia" ? rowsNoDia : allRows).length, foraDoPeriodo);
  const buscaCurta = busca.trim() !== "" && busca.trim().length < MIN_LETRAS_DA_BUSCA;
  const textoDaTabela = buscaCurta
    ? `Digite ao menos ${MIN_LETRAS_DA_BUSCA} letras para buscar. ${recorte ?? ""}`.trim()
    : recorte;
  const temMaisAntigas = escopo.modo === "periodo" && escopo.dias !== null && foraDoPeriodo > 0;

  const openReportForVacancy = (vacancyId: string) =>
    openReports?.find((r) => r.vacancyId === vacancyId && r.status === "OPEN") ?? null;

  /** Abre os detalhes pela lista carregada ou, fora dela, procurando a vaga na API. */
  const abrirVaga = async (idOuCodigo: string): Promise<boolean> => {
    if (vacancies?.some((v) => v.id === idOuCodigo)) {
      setModalDetalhesId(idOuCodigo);
      return true;
    }
    setAbrindoVaga(true);
    try {
      const vaga = await procurarVaga(idOuCodigo);
      if (vaga) {
        setModalDetalhesId(vaga.id);
        return true;
      }
      toast.error("Vaga não encontrada com este ID.");
    } catch {
      toast.error("Não foi possível buscar a vaga. Tente de novo.");
    } finally {
      setAbrindoVaga(false);
    }
    return false;
  };

  /** De outra tela ou da fila de relatos. Sem achar, sobra a busca por ID já preenchida. */
  const openVacancyById = async (vacancyId: string) => {
    if (await abrirVaga(vacancyId)) return;
    setBuscaIdInput(vacancyId);
    setModalBuscarId(true);
  };

  // "Abrir a vaga" da fila do suporte: `/jobs?vaga=<id>` abre o modal da vaga quando a lista
  // carrega. Lido de `window.location`, e não de `useSearchParams`, que pediria um <Suspense> em
  // volta da página.
  const [vagaDoLink, setVagaDoLink] = useState<string | null>(null);
  useEffect(() => {
    setVagaDoLink(vacancyIdFromSearch(window.location.search));
  }, []);
  useEffect(() => {
    if (!vagaDoLink || !vacancies) return;
    setVagaDoLink(null);
    window.history.replaceState(null, "", window.location.pathname);
    void openVacancyById(vagaDoLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uma vez por link, quando a lista chega
  }, [vagaDoLink, vacancies]);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 5) {
      toast.error("Informe um motivo com pelo menos 5 caracteres.");
      return;
    }
    const mustExplain = needsOverrideReason(cancelEffectiveChoice, cancelRulePreview);
    if (mustExplain && cancelOverrideReason.trim().length < 5) {
      toast.error("Explique por que este valor não segue a regra (pelo menos 5 caracteres).");
      return;
    }
    try {
      const result = await cancelMutation.mutateAsync({
        vacancyId: cancelTarget.raw.id,
        reason: cancelReason.trim(),
        // Sem a prévia (chave desligada), o corpo é o de hoje: só o tipo de estorno.
        refundType: cancelRulePreview ? cancelEffectiveChoice : cancelRefundType,
        ...(mustExplain ? { overrideReason: cancelOverrideReason.trim() } : {}),
      });
      // Faturado: nada foi pago por Pix, o aviso diz o efeito na fatura.
      toast.success(
        result.cancellation
          ? cancellationResultMessage(result.cancellation, cancelTarget.raw.paymentMethod === "INVOICE")
          : cancelResultMessage(result, cancelTarget.raw.paymentMethod === "INVOICE", {
              requested: cancelRefundType,
              // Freelancer aceito = pagamento faturado liquidado; sem ele, o aviso é neutro.
              confirmedFreelancer: cancelTarget.raw.providerId ? true : undefined,
            }),
      );
      setCancelTarget(null);
      setCancelReason("");
      setModalDetalhesId(null);
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Falha ao cancelar a vaga."));
    }
  };

  /** "Deu tudo certo": conclui a vaga e paga o repasse (PIX) ao freelancer. */
  const handleFinalizeVacancy = async () => {
    if (!modalDetalhes) return;
    if (
      !window.confirm(
        "Finalizar esta vaga e pagar o freelancer?\n\nMarca o serviço como concluído e dispara o repasse (PIX) ao freelancer, junto dos documentos fiscais. Use quando o serviço foi realizado e está tudo certo. Não paga em dobro se já foi pago.\n\nEm vaga de empresa faturada, o Pix pode esperar a fatura da empresa: sai quando ela pagar, ou no teto garantido pela Freela.",
      )
    ) {
      return;
    }
    try {
      const res = await finalizeMutation.mutateAsync({ vacancyId: modalDetalhes.raw.id });
      if (res.repasseStatus === "COMPLETED") {
        toast.success("Vaga finalizada e repasse pago ao freelancer.");
      } else if (res.repasseStatus === "FAILED") {
        toast.warning(
          `Vaga finalizada, mas o repasse falhou: ${res.failureReason ?? "motivo desconhecido"}. Corrija e use "pagar repasse".`,
        );
      } else if (repasseHeldOrReviewNotice(res.repasseStatus)) {
        // Faturado (ADR-017): o Pix espera a fatura; ou o crédito ficou em verificação.
        toast.info(`Vaga finalizada: ${repasseHeldOrReviewNotice(res.repasseStatus)}`);
      } else {
        toast.success("Vaga finalizada. O repasse ainda não foi processado.");
      }
      setModalDetalhesId(null);
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Falha ao finalizar a vaga."));
    }
  };

  const handleConfirmRemoveCandidacy = async () => {
    if (!removeTarget) return;
    try {
      const result = await removeCandidacyMutation.mutateAsync({
        vacancyId: removeTarget.vacancyId,
        candidacyId: removeTarget.candidacyId,
        reason: removeReason.trim() || undefined,
      });
      // `reserveCalled` = a API abriu a chamada do suplente (com a subida direta ligada, quem já
      // aceitou ser chamado assume na hora). A resposta NÃO diz se ele já assumiu: só "foi chamado".
      // API anterior: o campo não vem e vale `false`.
      toast.success(
        result.reserveCalled
          ? `${removeTarget.providerName} desvinculado. O suplente foi chamado.`
          : result.vacancyReopened
            ? `${removeTarget.providerName} desvinculado. Vaga reaberta para novos candidatos.`
            : `${removeTarget.providerName} desvinculado da vaga.`,
      );
      setRemoveTarget(null);
      setRemoveReason("");
    } catch (err) {
      const api = apiErrorOf(err);
      if (api.status === 409 && api.code === "CANDIDACY_CHANGED") {
        // Nada foi alterado: outra pessoa (ou o próprio freelancer) mexeu antes. NÃO é sucesso, então
        // o diálogo fica aberto com o aviso (a lista já foi relida pelo `onSettled`); Confirmar apaga.
        toast.error("A vaga mudou desde que você abriu. Atualize a página.");
        setRemoveTarget((t) => (t ? { ...t, changed: true } : t));
        return;
      }
      toast.error(getAxiosErrorMessage(err, "Falha ao desvincular o freelancer."));
      // Fecha o modal mesmo no erro. A lista ja foi recarregada pelo
      // `onSettled` da mutation, entao manter o modal aberto so convida a
      // repetir o clique contra um estado que nao existe mais — foi o que
      // rendeu dez tentativas seguidas em 19/08/2026. Se a falha tiver sido
      // passageira, o botao continua la na lista ja atualizada.
      setRemoveTarget(null);
      setRemoveReason("");
    }
  };

  const handleBuscarPorId = async () => {
    const id = buscaIdInput.trim();
    if (!id) {
      toast.error("Informe o ID da vaga.");
      return;
    }
    if (!isVacancyCode(id)) {
      toast.error("Isto não é o código de uma vaga. Para procurar por empresa ou título, use a busca da tabela.");
      return;
    }
    if (!(await abrirVaga(id))) return;
    setModalBuscarId(false);
    setBuscaIdInput("");
  };

  if (isChecking || !allowed) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <p className="text-red-500">Erro ao carregar vagas.</p>
          <Button variant="outline" onClick={() => void recarregarVagas()}>
            Tentar de novo
          </Button>
        </div>
      </div>
    );
  }

  const columns = [
    {
      header: "Empresa",
      accessor: (row: Row) => (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="md:max-w-[200px] md:line-clamp-2 font-medium text-[#1d1d1b]" title={row.empresa}>
            {row.empresa}
          </span>
          <GrandesRedesBadge isGrandesRedes={row.grandesRedes} />
        </span>
      ),
      sortable: true,
      sortAccessor: (r: Row) => r.empresa,
    },
    {
      header: "Lugar",
      accessor: (row: Row) => {
        const { place, street } = shortAddress(row.cidade);
        return (
          <span className="block max-w-[220px]" title={row.cidade}>
            <span className="block truncate">{place}</span>
            {street && <span className="block truncate text-xs text-[#737373]">{street}</span>}
          </span>
        );
      },
      className: "hidden md:table-cell",
      sortable: true,
      sortAccessor: (r: Row) => r.cidade,
    },
    {
      header: "Cargo",
      accessor: (row: Row) => (
        <span className="max-w-[160px] line-clamp-2" title={row.cargo}>
          {cargoLabel(row.cargo)}
        </span>
      ),
      sortable: true,
      sortAccessor: (r: Row) => cargoLabel(r.cargo),
    },
    ...(isSuperAdmin
      ? [
          {
            header: "Consultor",
            accessor: (row: Row) =>
              row.consultor ? (
                <span className="text-[#1d1d1b]">{row.consultor}</span>
              ) : (
                <span className="text-[#a3a3a3]">—</span>
              ),
            className: "hidden md:table-cell",
            sortable: true,
            sortAccessor: (r: Row) => r.consultor ?? "",
          },
        ]
      : []),
    {
      header: "Candidatos",
      accessor: (row: Row) => (
        <span className="inline-flex items-center gap-1.5">
          <Users className="w-4 h-4 text-[#737373]" />
          {row.semPendente ? (
            <span>
              0 <span className="block text-xs text-[#737373]">{row.semPendente}</span>
            </span>
          ) : (
            row.candidatos
          )}
        </span>
      ),
      sortable: true,
      sortAccessor: (r: Row) => (r.semPendente ? 0 : r.candidatos),
    },
    {
      header: "Valor/FL",
      accessor: "valor" as const,
      className: "hidden lg:table-cell",
      sortable: true,
      sortAccessor: (r: Row) => r.raw.payment,
    },
    {
      header: "Aberta em",
      accessor: "abertaEm" as const,
      className: "hidden lg:table-cell",
      sortable: true,
      // Vaga sem createdAt vai para o fim na ordenação decrescente em vez de
      // virar Invalid Date (que compara como NaN e embaralha a coluna toda).
      sortAccessor: (r: Row) => (r.raw.createdAt ? new Date(r.raw.createdAt).getTime() : 0),
    },
    {
      // Dia e horário juntos (eram 2 colunas): a linha fica mais estreita e o
      // Status e o "Ver" cabem na tela.
      header: "Data do serviço",
      accessor: (row: Row) => (
        <span className="block whitespace-nowrap">
          {row.data}
          <span className="block text-xs text-[#737373]">{row.horario}</span>
        </span>
      ),
      sortable: true,
      sortAccessor: (r: Row) => new Date(r.raw.date),
    },
    {
      header: "Disparo",
      accessor: (row: Row) => (
        // O anúncio no grupo da cidade é best-effort: quando a Evolution cai, a
        // vaga entra e ninguém no grupo sabe. Esta coluna é o único lugar em
        // que isso aparece — e ela diz também se saiu sozinho ou na mão.
        <VacancyDispatchCell
          vacancyId={row.id}
          record={registrosDisparo.get(`${row.id}::${GROUP_BROADCAST_STAGE}`)}
          module="empresa"
          broadcastAt={row.raw.groupBroadcastAt}
        />
      ),
      className: "hidden lg:table-cell",
      // No cartão do celular o selo já vai embaixo do Status (e o reenvio fica
      // no modal da vaga): sem isto o selo apareceria duas vezes.
      mobile: "hide" as const,
    },
    {
      // Contrato · Recibo · RPA · NF-e em quatro pastilhas; o motivo vai no
      // tooltip. "—" quando a API ainda não manda o campo.
      header: "Documentos",
      accessor: (row: Row) => (
        <VacancyDocumentsCell documents={row.raw.documents} detail={row.raw.documentsDetail} />
      ),
      className: "hidden lg:table-cell",
    },
    {
      header: "Status",
      // Presa na direita da tabela: com a rolagem para o lado, o Status e o
      // "Ver" continuam à vista (antes ficavam fora da tela).
      className:
        "md:sticky md:right-0 md:z-[1] md:bg-white md:group-hover/row:bg-[#f7f7f7] md:shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.12)]",
      accessor: (row: Row) => {
        const naoDivulgada = isRowNotBroadcast(registrosDisparo, row, avisosRespondidos);
        return (
          <div className="flex items-start justify-end gap-2 md:justify-between">
            <div className="flex flex-col items-end gap-1 md:items-start">
              <div className="flex flex-wrap items-center gap-1">
                <StatusBadge status={row.statusExibido} />
                {naoDivulgada && <NotBroadcastBadge />}
              </div>
              {/* Sub-estado da presença (R7, lote de 30/11): só com o bloco operacional da API. */}
              <PresenceStageBadge ops={row.raw.ops} />
              {/* Celular e tablet: a coluna "Disparo" não aparece, então o selo da
                  divulgação vem aqui, em 2ª linha (o reenvio fica no modal). Com
                  "Não divulgada" já ao lado do status, só aparece se houver
                  rodada (falhou / enviando) — senão repetiria a mesma coisa. */}
              {(!naoDivulgada ||
                Boolean(findGroupBroadcastRecord(registrosDisparo, row.id)?.groupBroadcast?.lastRound)) && (
                <GroupDispatchBadge
                  record={findGroupBroadcastRecord(registrosDisparo, row.id)}
                  vacancyBroadcastAt={row.raw.groupBroadcastAt}
                  className="lg:hidden"
                />
              )}
            </div>
            {/* Computador: o "Ver" fica junto do Status (a coluna Ações é só do celular). */}
            <button
              type="button"
              onClick={() => setModalDetalhesId(row.id)}
              className="hidden md:inline-flex shrink-0 items-center gap-1 rounded-md border border-[#e5e5e5] bg-white px-2 py-1 text-xs font-medium text-[#1d1d1b] hover:border-[#eca826] hover:text-[#eca826] cursor-pointer transition-colors"
              title="Ver"
              aria-label={`Ver a vaga de ${row.empresa}`}
            >
              <Eye className="w-3.5 h-3.5" />
              Ver
            </button>
          </div>
        );
      },
    },
    {
      header: "Ações",
      // Só no cartão do celular: no computador o "Ver" está na coluna Status.
      className: "md:hidden",
      accessor: (row: Row) => (
        <div className="flex items-center gap-1">
          <button
            onClick={() => setModalDetalhesId(row.id)}
            className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors"
            title="Ver"
          >
            <Eye className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  // A tabela abre pela data do serviço, mais recente primeiro. O índice vem do
  // título: um número fixo (era 5) apontava para outra coluna quando entraram
  // "Consultor" (só super-admin), "Aberta em" e "Candidatos".
  const dataDoServicoIndex = columns.findIndex((c) => c.header === "Data do serviço");

  // O filtro de consultor (só super-admin) é o MESMO estado na tabela e no painel: a lista
  // carregada já vem filtrada. Por isso ele aparece nos dois modos, com aviso no painel.
  const consultorEscolhido = selectedConsultantId
    ? (consultants?.find((c) => c.id === selectedConsultantId) ?? null)
    : null;
  const filtroConsultor = (id: string) => (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-xs font-medium text-[#737373]">
        Consultor:
      </label>
      <select
        id={id}
        value={selectedConsultantId}
        onChange={(e) => setSelectedConsultantId(e.target.value)}
        className="rounded-lg border border-[#e5e5e5] bg-white px-3 py-1.5 text-xs font-medium text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
      >
        <option value="">Todos os consultores</option>
        {consultants?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} ({c.code})
          </option>
        ))}
      </select>
    </div>
  );

  // "Quem vai trabalhar" (modo operacional, telas.md a.5): o Titular com os 5 passos e os
  // contatos, e os suplentes. "Pagamento:" só para quem tem Financeiro (a rota do repasse exige).
  const podeVerPagamento = modoOperacional && hasPermission?.("FINANCE") === true;
  const quemVaiTrabalharProps: WhoWorksProps | null =
    opsCtx && modalDetalhes
      ? {
          ctx: opsCtx,
          titular: titularAceito,
          candidacies,
          candidaciesLoading: loadingCandidacies,
          candidaciesError: !!erroCandidatos,
          onRetryCandidacies: () => void recarregarCandidatos?.(),
          reserves: reservasDaVaga
            ? (reservasDaVaga.chosen ?? reservasDaVaga.reserves ?? [])
            : undefined,
          reservesView: reservasDaVaga ?? undefined,
          onCallNow: () => {
            setFormChamarAberto(true);
            // Espera o formulário abrir e leva a tela até a seção (um formulário só).
            requestAnimationFrame(() =>
              document.getElementById("suplentes-da-vaga")?.scrollIntoView({ behavior: "smooth", block: "start" }),
            );
          },
          reservesError: !!erroReservas,
          onRetryReserves: () => void recarregarReservas?.(),
          mapaHref: mapaHref({ id: modalDetalhes.raw.id }, vacancyDayISO(modalDetalhes.raw.date)),
          contractorPhone:
            detalheOperacional?.contractor.contactPhone ??
            contactOf(modalDetalhes.raw.contractorId)?.contactPhone ??
            null,
          operationsError: operacoes.isError,
          onRetryOperations: () => void operacoes.refetch(),
          payment: podeVerPagamento ? (
            opsCtx.ops.payout ? (
              <VacancyPayoutBlock
                vacancyId={modalDetalhes.raw.id}
                vacancyTitle={modalDetalhes.raw.title}
                serviceDay={modalDetalhes.data}
                companyName={modalDetalhes.empresa}
                freelancerName={modalDetalhes.providerName}
                withdrawalFailed={opsCtx.ops.payout.withdrawalStatus === "FAILED"}
              />
            ) : (
              <span className="text-[#525252]">nenhum pagamento ao freelancer gerado ainda.</span>
            )
          ) : undefined,
          onConfirm: handleConfirmCandidacy,
          confirming: confirmCandidacy.isPending,
          onPrestartConfirm: handleConfirmPrestart,
          prestartConfirming: confirmPrestart.isPending,
          onUnlink: ({ candidacyId, providerName }) =>
            setRemoveTarget({ vacancyId: modalDetalhes.raw.id, candidacyId, providerName }),
          // Serviço em andamento ou concluído (mesmo sem "Iniciar"): o "Desvincular" fica apagado.
          jobStatus: modalDetalhes.raw.job?.status ?? null,
          // As regras dos suplentes e os botões "Mudar suplentes", "Chamar suplente" e "Recolocar"
          // ficam logo abaixo dos lugares dos suplentes (a seção Suplentes em modo `controls`).
          suplentesControls: (
            <div id="suplentes-da-vaga">
              <VacancyReservesSection
                key={`reservas-${modalDetalhes.raw.id}`}
                vacancyId={modalDetalhes.raw.id}
                candidacies={candidacies}
                callFormOpen={formChamarAberto}
                onCallFormOpenChange={setFormChamarAberto}
                mode="controls"
                embedded
              />
            </div>
          ),
          onVerHistorico: () => {
            setAbaDaVaga({ id: modalDetalhesId, aba: "historico" });
            // No celular as abas ficam abaixo: leva a tela até elas.
            requestAnimationFrame(() =>
              document
                .getElementById(`abas-da-vaga-${modalDetalhes.raw.id}`)
                ?.scrollIntoView({ behavior: "smooth", block: "start" }),
            );
          },
          // 03/12: "Desvincular suplente" em cada linha (mesma consulta de suplentes da página).
          reservesVacancyId: modalDetalhesId ?? undefined,
          // Residual API-6: "Desfazer início automático" (a rota exige JOBS, como esta tela).
          undoAutoStartVacancyId: hasPermission?.("JOBS") === true ? modalDetalhes.raw.id : undefined,
          vacancy: {
            role: cargoLabel(modalDetalhes.cargo),
            company: modalDetalhes.empresa,
            when: `${modalDetalhes.data} · ${modalDetalhes.horario}`,
            address: modalDetalhes.cidade !== "N/A" ? modalDetalhes.cidade : null,
            value: modalDetalhes.valor,
            valueLabel: modalDetalhes.valorTitulo,
          },
        }
      : null;

  // A lista de candidatos (a de sempre). No modo operacional ela desce para baixo do grid e
  // mostra só os outros candidatos; fora dele fica na coluna da esquerda, como antes.
  const listaDeCandidatos = modalDetalhes ? (
    <VacancyCandidacyList
      // Uma lista por vaga: "Mostrar os outros", a ordem e o perfil aberto não passam para outra vaga.
      key={`candidatos-${modalDetalhes.id}`}
      candidacies={candidacies}
      loading={loadingCandidacies}
      scrollable={false}
      // Reunião de 30/11: com titular aceito, os alocados (titular, suplente 1 e 2) vêm no
      // topo e os demais ficam atrás de "Mostrar os outros N candidatos". Sem a lista de
      // suplentes (carregando ou sem resposta), a lista fica como sempre — nunca esconde
      // um suplente por não saber quem é.
      allocation={
        reservasDaVaga
          ? {
              reserves: reservasDaVaga.chosen ?? reservasDaVaga.reserves ?? [],
              // Modo operacional (lote de 30/11, a.8): titular e suplentes sobem para
              // "Quem vai trabalhar"; aqui ficam só os outros, atrás do botão.
              ...(modoOperacional ? { hideAllocated: true } : {}),
            }
          : undefined
      }
      // O "zoom" do candidato (foto clicada) mostra o trabalho junto com a pessoa.
      vacancy={{
        role: cargoLabel(modalDetalhes.cargo),
        company: modalDetalhes.empresa,
        when: `${modalDetalhes.data} · ${modalDetalhes.horario}`,
        address: modalDetalhes.cidade !== "N/A" ? modalDetalhes.cidade : null,
        value: modalDetalhes.valor,
        valueLabel: modalDetalhes.valorTitulo,
      }}
      actions={
        modalDetalhes.raw?.id ? (
          <AccelerateVacancyBar
            key={`acelerar-${modalDetalhes.raw.id}`}
            vacancyId={modalDetalhes.raw.id}
            vacancyOpen={modalDetalhes.raw.status === "OPEN"}
            startTime={modalDetalhes.raw.startTime}
            candidacies={candidacies}
            loadingCandidacies={loadingCandidacies}
            company={modalDetalhes.empresa}
            billingMode={contactOf(modalDetalhes.raw.contractorId)?.billingMode}
            valueLabel={modalDetalhes.valor}
            subtitle={`${cargoLabel(modalDetalhes.cargo)} · ${modalDetalhes.data}, ${modalDetalhes.horario}`}
            choose={chooseFlow}
          />
        ) : undefined
      }
      chooseMode={
        chooseFlow.active
          ? {
              selection: chooseFlow.selection,
              onToggle: chooseFlow.toggle,
              reserveEligibleIds: chooseFlow.reserveEligibleIds,
              maxReserves: chooseFlow.maxReserves,
              onReview: chooseFlow.openReview,
              busy: chooseFlow.isPending,
            }
          : undefined
      }
      onConfirm={handleConfirmCandidacy}
      confirming={confirmCandidacy.isPending}
      onReinstate={handleReinstateCandidacy}
      reinstating={reinstateCandidacy.isPending}
      onAccept={handleAcceptCandidacy}
      accepting={acceptCandidacy.isPending}
      onRotationRelease={(candidacy) => {
        const target = releaseTargetOfRow({
          providerName: candidacy.providerName,
          providerGlobalId: candidacy.provider?.providerGlobalId,
          rotation: candidacy.rotation,
        });
        if (!target) return;
        // A liberação precisa cobrir o DIA DA VAGA (vale até `validUntil`, inclusive): o
        // diálogo abre com ele. Candidato pendente: "Liberar e colocar" refaz o aceite.
        const nome = candidacy.providerName ?? "Freelancer";
        setRotationRelease(
          rowReleaseRequest({
            target,
            initialValidUntil: vacancyDayISO(modalDetalhes?.raw.date) ?? undefined,
            pending: candidacy.status === "PENDING",
            choosing: chooseFlow.active,
            confirmPlace: acceptConfirmText(nome),
            place: async () => {
              await acceptCandidacy.mutateAsync(candidacy.id);
              toast.success(`${nome} foi colocado(a) na vaga. A empresa foi avisada.`);
            },
          }),
        );
      }}
      onRestore={handleRestoreCandidacy}
      restoring={restoreCandidacy.isPending}
      onPrestartConfirm={handleConfirmPrestart}
      prestartConfirming={confirmPrestart.isPending}
      vacancyOpen={modalDetalhes?.raw.status === "OPEN"}
      onUnlink={
        modalDetalhes?.raw.id
          ? ({ candidacyId, providerName }) =>
              setRemoveTarget({
                vacancyId: modalDetalhes.raw.id,
                candidacyId,
                providerName,
              })
          : undefined
      }
    />
  ) : null;

  return (
    <div>
      <PageHeader
        title="Vagas Empresa"
        description="Gerencie as vagas e solicitações de freelancers"
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => setModoPainel((v) => !v)}
              className="border-[#e5e5e5] text-[#1d1d1b] hover:bg-[#f7f7f7] font-medium"
              title={
                modoPainel
                  ? "Vagas em tabela, com escolha de período, filtro por etapa e busca em todo o histórico"
                  : "Vagas em colunas por etapa, de hoje em diante, para acompanhar na TV"
              }
            >
              {modoPainel ? (
                <Table2 className="w-4 h-4 mr-2" />
              ) : (
                <LayoutGrid className="w-4 h-4 mr-2" />
              )}
              {modoPainel ? "Ver tabela" : "Ver painel"}
            </Button>
            {modoPainel ? (
              <Button
                variant="outline"
                onClick={() => setAutoSettingsOpen(true)}
                className="border-[#e5e5e5] text-[#1d1d1b] hover:bg-[#f7f7f7] font-medium"
                title="Ligar/desligar o disparo automático das mensagens do suporte"
              >
                <Bot className="w-4 h-4 mr-2" />
                Automação
              </Button>
            ) : null}
            <Button
              variant="outline"
              onClick={() => setModalBuscarId(true)}
              className="border-[#e5e5e5] text-[#1d1d1b] hover:bg-[#f7f7f7] font-medium"
            >
              <Search className="w-4 h-4 mr-2" />
              Buscar por ID
            </Button>
            <Button className="bg-[#eca826] text-white hover:bg-[#d4951e] font-medium">
              <Plus className="w-4 h-4 mr-2" />
              Criar Job
            </Button>
          </div>
        }
      />

      <div className="mb-6" />

      <IssueReportQueue
        reports={openReports?.filter((r) => r.module !== "FREELA_EM_CASA")}
        onOpen={(vacancyId) => void openVacancyById(vacancyId)}
      />

      {abrindoVaga && !modalBuscarId ? (
        <p
          role="status"
          className="mb-3 flex items-center gap-2 rounded-lg border border-[#e5e5e5] bg-white px-3 py-2 text-sm text-[#737373]"
        >
          <Loader2 className="h-4 w-4 animate-spin text-[#eca826]" />
          Abrindo a vaga…
        </p>
      ) : null}

      {modoPainel && isSuperAdmin ? (
        // O filtro de consultor também vale no painel (a lista já vem filtrada): sem esta
        // faixa, quem escolhia um consultor na tabela voltava ao painel com vagas a menos
        // e nenhum aviso.
        <div
          data-testid="painel-filtro-consultor"
          className={`mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 ${
            selectedConsultantId
              ? "border-amber-300 bg-amber-50"
              : "border-[#e5e5e5] bg-white"
          }`}
        >
          {filtroConsultor("consultor-filter-painel")}
          {selectedConsultantId ? (
            <>
              <span className="text-xs text-amber-900">
                O painel mostra só as vagas das empresas de{" "}
                <strong>
                  {consultorEscolhido
                    ? `${consultorEscolhido.name} (${consultorEscolhido.code})`
                    : "um consultor"}
                </strong>
                .
              </span>
              <button
                type="button"
                onClick={() => setSelectedConsultantId("")}
                className="cursor-pointer rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
              >
                Mostrar todos os consultores
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {contatos.isError && !contatos.isLoading && (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-[#8a5300]">
          Não conseguimos buscar o telefone de algumas empresas.
          <Button variant="outline" size="sm" className="min-h-11 sm:min-h-0" onClick={contatos.retry}>
            Tentar de novo
          </Button>
        </div>
      )}

      {avisosFalharam && <ReadFailure text={OUTREACH_FAILED} onRetry={() => void relerAvisos()} />}

      {/* Data do SERVIÇO (não a de publicação): é por ela que se pergunta "o que tem amanhã". */}
      <ServiceDayBar
        filtro={filtroDia}
        onChange={setFiltroDia}
        rotuloSemFiltro={modoPainel ? "De hoje em diante" : "Todo o período"}
        total={trocandoRecorte ? null : rowsNoDia.length}
      />

      <ListRangeBar
        dias={diasDaTabela}
        onDias={setDiasDaTabela}
        mostrarPeriodo={escopo.modo === "periodo"}
        // No painel, é o quadro que diz o que ficou de fora e que está carregando.
        texto={modoPainel ? null : textoDaTabela}
        carregando={!modoPainel && atualizando}
      />

      {modoPainel ? (
        <VacancyBoard
          // `rowsNoDia` e não `rows`: o painel mostra o fluxo inteiro, ignorando o
          // filtro de status da tabela — as colunas JÁ são o recorte por etapa.
          diaEscolhido={dataFiltro || null}
          foraDaLista={dataFiltro ? 0 : foraDoPeriodo}
          carregando={trocandoRecorte}
          vacancies={rowsNoDia.map((r) => ({
            id: r.id,
            bucket: r.bucket,
            empresa: r.empresa,
            grandesRedes: r.grandesRedes,
            cargo: cargoLabel(r.cargo),
            cidade: r.cidade,
            candidatos: r.candidatos,
            // Já formatados aqui: o painel não faz conta nem formata data, para
            // que o card e a linha da tabela nunca divirjam no mesmo número.
            valor: r.valor,
            valorCents: r.money.contractorPaidCents,
            // Resíduo (nossa margem): base − repasse real quando decomposta
            // (= taxa + pix + seguro); no legado, taxa % + taxa fixa.
            residuoCents: r.money.residuoCents,
            data: r.data,
            turno: r.horario,
            freelancer: r.providerName,
            freelancerTelefone: r.raw.providerPhone ?? null,
            // Contato e telefone vêm do cadastro do contratante, não da vaga:
            // é o número que o suporte usa para a saudação e para as cobranças.
            contratanteContato: contactOf(r.raw.contractorId)?.contactName ?? null,
            contratanteTelefone: contactOf(r.raw.contractorId)?.contactPhone ?? null,
            contratanteTelefoneEstado: telefonePendente(r.raw.contractorId),
            raw: r.raw,
          }))}
          isFetching={isFetching}
          // Vagas Empresa é onde o time de suporte trabalha: o painel aqui não
          // é só o quadro da TV, é a fila de atendimento.
          areaDeTrabalho
          // Ações revistas (lote de 30/11): "Pagamento falhou" só para quem tem Financeiro.
          financeiro={hasPermission?.("FINANCE") === true}
          quemTicou={user?.name ?? null}
          onReenviarGrupo={async (vacancyId) => {
            setAvisandoId(vacancyId);
            try {
              const r = await reenviarNoGrupo.mutateAsync({ vacancyId, module: "empresa" });
              // API nova: a rodada vai para todos os grupos no raio, em fila.
              toast.success(
                !r.roundId
                  ? "Vaga reenviada no grupo da cidade."
                  : r.destinations.length > 0
                    ? `Enviando a vaga para ${grupos(r.destinations.length)}, 1 a cada ~${SEGUNDOS_ENTRE_GRUPOS} s. Veja quais receberam em Detalhes da vaga.`
                    : "Envio pedido. Veja quais grupos receberam em Detalhes da vaga.",
              );
              // Auto-tica "Divulgar de novo no grupo de WhatsApp".
              await marcarAcaoDoChecklist(vacancyId, "divulgar_grupo");
            } catch (e) {
              // 409 (vaga não aberta / envio em andamento), 400 e sem resposta:
              // o mesmo aviso do modal e da coluna.
              avisarErroDoReenvio(e);
            } finally {
              setAvisandoId(null);
            }
          }}
          // Mesmo modal da tabela: o quadro devolve só o id e a página resolve
          // a linha, para não haver duas telas de detalhe da vaga.
          onSelect={(vacancyId) => setModalDetalhesId(vacancyId)}
          avisados={avisosEnviados}
          avisando={avisandoId}
          onAvisar={async (vacancyId, stage) => {
            setAvisandoId(vacancyId);
            try {
              const r = await enviarAviso.mutateAsync({
                vacancyId,
                stage: stage as OutreachStage,
              });
              toast.success(`Aviso enviado para ${r.phone}.`);
              // Auto-tica a cobrança correspondente à etapa avisada.
              await marcarAcaoDoChecklist(
                vacancyId,
                stage === "awaitingSelection" ? "cobrar_escolha" : "cobrar_pagamento",
              );
            } catch (e) {
              // A mensagem da API é específica ("contratante sem telefone"),
              // e é ela que diz o que fazer — não pode virar "tente de novo".
              toast.error(getAxiosErrorMessage(e) || "Não foi possível enviar o aviso.");
            } finally {
              setAvisandoId(null);
            }
          }}
        />
      ) : (
      <DataTable
          columns={columns}
          data={rows}
          // Clicar em qualquer ponto da linha abre os detalhes (os botões da
          // linha, como "Reenviar" e as pastilhas de documento, seguem iguais).
          onRowClick={(row) => setModalDetalhesId(row.id)}
          searchPlaceholder="Buscar por empresa, título ou código..."
          // A busca vai à API: a lista carregada tem só o período escolhido.
          controlledSearch={{ value: busca, onChange: setBusca }}
          isFetching={atualizando}
          footer={
            temMaisAntigas ? (
              <div className="flex flex-col items-start gap-2 border-t border-[#e5e5e5] p-4 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-xs text-[#737373]">
                  {n(foraDoPeriodo)} {foraDoPeriodo === 1 ? "vaga mais antiga" : "vagas mais antigas"} fora do período.
                </span>
                <Button
                  variant="outline"
                  disabled={atualizando}
                  onClick={() => setDiasDaTabela((dias) => (dias === null ? null : dias + DIAS_POR_VEZ))}
                  className="w-full border-[#e5e5e5] text-[#1d1d1b] hover:bg-[#f7f7f7] sm:w-auto"
                >
                  Carregar mais {DIAS_POR_VEZ} dias
                </Button>
              </div>
            ) : undefined
          }
          defaultSort={
            dataDoServicoIndex >= 0 ? { index: dataDoServicoIndex, direction: "desc" as const } : undefined
          }
          filters={
            <div className="flex flex-col gap-3">
              {isSuperAdmin && filtroConsultor("consultor-filter")}
              <div className="flex gap-2 flex-wrap">
              {(
                [
                  {
                    key: "all",
                    label: `${temMaisAntigas ? "Todas do período" : "Todas"} (${n(rowsNoDia.length)})`,
                  },
                  // Mesma ordem do funil do Modo Painel: os chips e as colunas
                  // são a mesma classificação, e trocar a ordem entre os dois
                  // faria a tabela e o quadro parecerem coisas diferentes.
                  {
                    key: "open",
                    label: `Abertas s/ candidato (${n(contar("open"))})`,
                  },
                  {
                    key: "awaitingSelection",
                    label: `Aguardando seleção (${n(contar("awaitingSelection"))})`,
                  },
                  {
                    key: "awaitingPayment",
                    label: `Aguardando pagamento (${n(contar("awaitingPayment"))})`,
                  },
                  {
                    key: "confirmed",
                    label: `Freela confirmado (${n(contar("confirmed"))})`,
                  },
                  {
                    key: "inProgress",
                    label: `Em andamento (${n(contar("inProgress"))})`,
                  },
                  // Lote de 01/12, item 1: serviço iniciado com o turno já acabado, esperando a
                  // empresa (ou o suporte) confirmar a presença. Sem o bloco, o chip não existe.
                  ...(comBlocoOperacional
                    ? ([
                        {
                          key: "awaitingAttendance",
                          label: `Turno acabou · falta confirmar (${n(contar("awaitingAttendance"))})`,
                        },
                      ] as const)
                    : []),
                  {
                    key: "completedAwaitingReview",
                    label: `Concluídas · falta avaliação (${n(contar("completedAwaitingReview"))})`,
                  },
                  {
                    // Concluída não depende da avaliação (pedido do Diego, 14/12/2026): o chip
                    // "Concluídas" soma as duas etapas e o "falta avaliação" é o recorte delas.
                    key: "completedReviewed",
                    label: `Concluídas (${n(contar("completedReviewed") + contar("completedAwaitingReview"))})`,
                  },
                  {
                    key: "lost",
                    label: `Perdidas (${n(contar("lost"))})`,
                  },
                  {
                    key: "cancelled",
                    label: `Canceladas (${n(contar("cancelled"))})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  onClick={() => setStatusFilter(f.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    statusFilter === f.key
                      ? "bg-[#eca826] text-white"
                      : "bg-[#f7f7f7] text-[#737373] hover:text-[#1d1d1b]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
              </div>
            </div>
          }
        />
      )}

      {/* Modal Detalhes da Vaga */}
      <VacancyClockProvider tzShiftMinutes={modalDetalhes?.raw.tzShiftMinutes}>
      <Dialog
        open={!!modalDetalhes}
        onOpenChange={(open) => !open && setModalDetalhesId(null)}
        className="max-w-6xl"
      >
        <DialogContent
          className="flex max-h-[90vh] flex-col overflow-hidden p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Detalhes da Vaga"
        >
          <DialogClose onClick={() => setModalDetalhesId(null)} />
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-3 pr-8">
              <DialogTitle>Detalhes da Vaga</DialogTitle>
              {/* F4 (A4): Ficha da contratação, ao lado do título, só com RECORDS. */}
              <FichaLink vacancyId={modalDetalhes?.raw.id} variant="button" />
            </div>
          </DialogHeader>
          {modalDetalhes && (
            <div
              data-testid="modal-vaga-corpo"
              className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 -mr-1 text-sm"
            >
              {(() => {
                const settlement = parseCancellationSettlement(modalDetalhes.raw.cancellationSettlement);
                return settlement ? (
                  <CancellationSettlementPanel
                    settlement={settlement}
                    canAct={hasPermission("FINANCE")}
                    handlers={{
                      onRetry: async (id, reason) => {
                        try {
                          const r = await settlementActions.retry.mutateAsync({ id, reason });
                          toast.success(`Pagamento repetido: ${r?.outcome ?? "feito"}.`);
                        } catch (err) {
                          toast.error(getAxiosErrorMessage(err, "Não foi possível repetir o pagamento."));
                          throw err;
                        }
                      },
                      onPaidExternally: async (id, reason) => {
                        try {
                          await settlementActions.paidExternally.mutateAsync({ id, reason });
                          toast.success("Marcado como pago por fora.");
                        } catch (err) {
                          toast.error(getAxiosErrorMessage(err, "Não foi possível marcar como pago."));
                          throw err;
                        }
                      },
                      onAdjust: async (id, body) => {
                        try {
                          const r = await settlementActions.adjust.mutateAsync({ id, ...body });
                          toast.success(r?.alreadyDone ? "Este ajuste já tinha sido feito." : "Ajuste gravado.");
                        } catch (err) {
                          toast.error(getAxiosErrorMessage(err, "Não foi possível ajustar."));
                          throw err;
                        }
                      },
                    }}
                  />
                ) : null;
              })()}
              <IssueReportResolution
                vacancy={modalDetalhes.raw}
                report={openReportForVacancy(modalDetalhes.raw.id)}
                faltaConfirmada={faltaNaVaga}
                onResolved={() => setModalDetalhesId(null)}
                onRequestCancel={() => {
                  setCancelTarget(modalDetalhes);
                  setCancelReason("");
                  resetCancelChoice();
                }}
              />

              <VacancyVipWindow vacancyId={modalDetalhes.id} />

              {/* Resumo da vaga: sempre à vista, compacto. O resto das informações fica no
                  bloco "Detalhes da vaga" (fechado), para a lista de candidatos vir primeiro. */}
              <div
                data-testid="resumo-vaga"
                className="flex flex-col gap-2 rounded-lg bg-[#f7f7f7] p-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4"
              >
                <p className="min-w-0 font-semibold text-[#1d1d1b]">
                  {modalDetalhes.empresa}
                  <GrandesRedesBadge isGrandesRedes={modalDetalhes.grandesRedes} className="ml-2 align-middle" />
                  <span className="font-normal text-[#737373]">
                    {" · "}
                    {cargoLabel(modalDetalhes.cargo)}
                    {" · "}
                    {modalDetalhes.data}
                    {" · "}
                    {modalDetalhes.horario}
                    {modalDetalhes.raw.tzShiftMinutes ? (
                      <>
                        {" "}
                        <VacancyClockNote />
                      </>
                    ) : null}
                  </span>
                </p>
                <StatusBadge
                  status={displayVacancyStatus(modalDetalhes.status, modalDetalhes.bucket, faltaNaVaga)}
                />
                <p className="text-[#1d1d1b]">
                  <span className="text-[#737373]">{modalDetalhes.valorTitulo}: </span>
                  <span className="font-semibold">{modalDetalhes.valor}</span>
                </p>
                {/* Modo operacional: o titular e o sinal de chegada sobem para "Quem vai trabalhar". */}
                {!modoOperacional && modalDetalhes.status === "filled" && modalDetalhes.providerName && (
                  <p className="text-green-900">
                    <span className="text-green-700">Freelancer alocado: </span>
                    <span className="font-semibold">{modalDetalhes.providerName}</span>
                  </p>
                )}
                {!modoOperacional && (
                  <ArrivalSignalLine signal={modalDetalhes.raw?.arrivalSignal} className="sm:basis-full" />
                )}
                {telefoneDoModal && !detalheOperacional?.contractor.contactPhone && (
                  <span
                    data-testid="telefone-do-contratante"
                    className="flex flex-wrap items-center gap-2 text-sm text-[#8a5300] sm:ml-auto"
                  >
                    {telefoneDoModal === "buscando" ? (
                      "Buscando o telefone da empresa…"
                    ) : (
                      <>
                        Não conseguimos buscar o telefone desta empresa.
                        <Button variant="outline" size="sm" className="min-h-11 sm:min-h-0" onClick={contatos.retry}>
                          Tentar de novo
                        </Button>
                      </>
                    )}
                  </span>
                )}
                {(() => {
                  const contato = modalDetalhes.raw?.contractorId
                    ? contactOf(modalDetalhes.raw.contractorId)
                    : undefined;
                  if (!contato?.contactPhone) return null;
                  const wa = whatsappLink(contato.contactPhone, "");
                  return (
                    <span className="flex flex-wrap items-center gap-3 sm:ml-auto">
                      <a
                        href={`tel:${contato.contactPhone}`}
                        className="inline-flex items-center gap-1.5 text-[#1d1d1b] transition-colors hover:text-[#eca826]"
                      >
                        <Phone className="h-3.5 w-3.5 text-[#737373]" />
                        {contato.contactPhone}
                      </a>
                      {wa && (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-8 items-center rounded-md border border-green-200 bg-green-50 px-2.5 text-xs font-medium text-green-700 transition-colors hover:bg-green-100"
                        >
                          WhatsApp da empresa
                        </a>
                      )}
                    </span>
                  );
                })()}
              </div>

              {/* Bloco "Agora" (modo operacional, telas.md a.7): a situação numa frase. */}
              {opsCtx ? <VacancyNowBlock ctx={opsCtx} /> : null}

              {/* "O que fazer agora" (a.2 bloco 6, P10): as mesmas ações do painel, antes das
                  informações (largura toda, no celular e no computador). */}
              {modoOperacional && quemVaiTrabalharProps ? (
                <VacancyActionsBlock
                  vacancy={modalDetalhes.raw}
                  bucket={modalDetalhes.bucket}
                  financeiro={podeVerPagamento}
                  quemTicou={user?.name ?? null}
                  dia={vacancyDayISO(modalDetalhes.raw.date)}
                  freelancerTelefone={
                    titularAceito?.providerPhone ?? detalheOperacional?.principal?.phone ?? modalDetalhes.raw.providerPhone ?? null
                  }
                  contratanteTelefone={
                    detalheOperacional?.contractor.contactPhone ??
                    contactOf(modalDetalhes.raw.contractorId)?.contactPhone ??
                    null
                  }
                  contexto={{
                    cargo: cargoLabel(modalDetalhes.cargo),
                    empresa: modalDetalhes.empresa,
                    data: modalDetalhes.data,
                    turno: modalDetalhes.horario,
                    freelancer: modalDetalhes.providerName ?? "",
                    contato: contactOf(modalDetalhes.raw.contractorId)?.contactName ?? "",
                  }}
                />
              ) : null}

              <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
                <div className="min-w-0 space-y-3">
              {modoOperacional && quemVaiTrabalharProps ? (
                <VacancyWhoWorksBlock key={`operacional-${modalDetalhes.id}`} {...quemVaiTrabalharProps} />
              ) : (
                <>
                  {listaDeCandidatos}
                  {/* Sem "Quem vai trabalhar": as regras e os botões dos suplentes ficam aqui. */}
                  {modalDetalhes.raw?.id && (
                    <div id="suplentes-da-vaga">
                      <VacancyReservesSection
                        key={`reservas-${modalDetalhes.raw.id}`}
                        vacancyId={modalDetalhes.raw.id}
                        candidacies={candidacies}
                        callFormOpen={formChamarAberto}
                        onCallFormOpenChange={setFormChamarAberto}
                        mode="withList"
                      />
                    </div>
                  )}
                </>
              )}

                </div>
                <div className="min-w-0 space-y-3">
              {/* Lote da vaga (vagas em lote, fatia 1): só leitura; sem lote na API não aparece. */}
              {modalDetalhes.raw?.id && (
                <VacancyLotLine
                  key={`lote-${modalDetalhes.raw.id}`}
                  vacancyId={modalDetalhes.raw.id}
                />
              )}

              {/* Duas abas: "Pré-seleção" (a lista da rodada, uma linha por pessoa, com a situação
                  de cada uma; a "Rodada de seleção" de sempre vem junto) e "Histórico" (chamadas e
                  trocas de suplentes, linha do tempo da vaga e histórico de preços). Chave própria
                  (`abas-`): as seções por vaga são irmãs e não dividem chave. */}
              {modalDetalhes.raw?.id && (
                <VacancyPreSelectionTabs
                  key={`abas-${modalDetalhes.raw.id}`}
                  vacancyId={modalDetalhes.raw.id}
                  candidacies={candidacies}
                  aba={abaDaVaga}
                  onAbaChange={(aba) => setAbaDaVaga({ id: modalDetalhesId, aba })}
                  historico={
                    <>
                      {/* A presença relida (a do bloco "Agora"), para o Histórico não contradizer o topo. */}
                      <VacancyRoadmap
                        vacancy={
                          detalheOperacional ? { ...modalDetalhes.raw, ops: detalheOperacional } : modalDetalhes.raw
                        }
                      />
                      <VacancyPriceHistorySection vacancyId={modalDetalhes.raw.id} />
                    </>
                  }
                />
              )}

                </div>
              </div>

              {/* Modo operacional (telas.md a.8): os outros candidatos, atrás do botão. */}
              {modoOperacional && quemVaiTrabalharProps ? listaDeCandidatos : null}

              <details data-testid="detalhes-vaga" className="group rounded-lg border border-[#e5e5e5]">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold text-[#1d1d1b] [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden />
                  Detalhes da vaga
                  <span className="font-normal text-[#737373]">
                    valores, contato, Pix, divulgação, link e feedbacks
                  </span>
                </summary>
                <div className="space-y-3 p-3 pt-0">
              <div className="grid grid-flow-row-dense grid-cols-2 gap-3">
                <div className="bg-[#f7f7f7] rounded-lg p-3">
                  <p className="text-[#737373]">Empresa</p>
                  <p className="font-semibold text-[#1d1d1b]">{modalDetalhes.empresa}</p>
                </div>
                <div className="bg-[#f7f7f7] rounded-lg p-3">
                  <p className="text-[#737373]">Cidade</p>
                  <p className="font-semibold text-[#1d1d1b]">{modalDetalhes.cidade}</p>
                </div>
                <div className="bg-[#f7f7f7] rounded-lg p-3">
                  <p className="text-[#737373]">Cargo</p>
                  <p className="font-semibold text-[#1d1d1b]">{cargoLabel(modalDetalhes.cargo)}</p>
                </div>
                <div className="bg-[#f7f7f7] rounded-lg p-3">
                  <p className="text-[#737373]">Quantidade</p>
                  <p className="font-semibold text-[#1d1d1b]">{modalDetalhes.qtd}</p>
                </div>
                <div className="bg-[#f7f7f7] rounded-lg p-3">
                  <p className="text-[#737373]">Preenchidas</p>
                  <p className="font-semibold text-[#1d1d1b]">{modalDetalhes.preenchidas}</p>
                </div>
                {/* No celular a conta não cabe em meia coluna: os valores quebravam em duas linhas. */}
                <div className="col-span-2 bg-[#f7f7f7] rounded-lg p-3 sm:col-span-1">
                  <p className="text-[#737373]">{modalDetalhes.valorTitulo}</p>
                  <p className="font-semibold text-[#1d1d1b]">{modalDetalhes.valor}</p>
                  {/* Discriminação (épico INSS por fora, 09/09): o que compõe o pago.
                     Taxa de serviço já líquida do desconto do plano (na fórmula v2,
                     "10% do valor do freelancer", sem desconto); a vaga extra da
                     cota do plano em linha própria (AD-0b); Pix e seguro são fixos;
                     o repasse fecha a conta. Legado: taxa − desconto + Pix. */}
                  <dl className="mt-1.5 space-y-0.5 text-[10px] text-[#737373]">
                    {modalDetalhes.money.intermediationCents != null && (
                      <div className="flex justify-between gap-2">
                        <dt>
                          {modalDetalhes.money.intermediationLabel}
                          {modalDetalhes.money.discountCents > 0 && (
                            <span className="text-green-700">
                              {" "}
                              (plano: −{formatCents(modalDetalhes.money.discountCents)})
                            </span>
                          )}
                        </dt>
                        <dd className="whitespace-nowrap tabular-nums">{formatCents(modalDetalhes.money.intermediationCents)}</dd>
                      </div>
                    )}
                    {modalDetalhes.money.feeReturnedCents > 0 && (
                      <div className="flex justify-between gap-2">
                        <dt>{modalDetalhes.money.intermediationLabel} devolvida (ainda no valor da vaga)</dt>
                        <dd className="whitespace-nowrap tabular-nums">{formatCents(modalDetalhes.money.feeReturnedCents)}</dd>
                      </div>
                    )}
                    {modalDetalhes.money.extraJobFeeCents > 0 && (
                      <div className="flex justify-between gap-2">
                        <dt>Vaga extra do mês</dt>
                        <dd className="whitespace-nowrap tabular-nums">{formatCents(modalDetalhes.money.extraJobFeeCents)}</dd>
                      </div>
                    )}
                    {modalDetalhes.money.pixCents != null && (
                      <div className="flex justify-between gap-2">
                        <dt>Taxa Pix</dt>
                        <dd className="whitespace-nowrap tabular-nums">{formatCents(modalDetalhes.money.pixCents)}</dd>
                      </div>
                    )}
                    {modalDetalhes.money.seguroCents != null && (
                      <div className="flex justify-between gap-2">
                        <dt>Seguro</dt>
                        <dd className="whitespace-nowrap tabular-nums">{formatCents(modalDetalhes.money.seguroCents)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <dt>Repasse ao freelancer</dt>
                      <dd className="whitespace-nowrap tabular-nums">{formatCents(modalDetalhes.money.repasseCents)}</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-t border-[#e5e5e5] pt-0.5 font-medium text-[#1d1d1b]">
                      <dt>
                        {modalDetalhes.money.decomposed && modalDetalhes.money.extraJobFeeCents > 0
                          ? "Nosso resíduo (taxa + vaga extra + Pix)"
                          : "Nosso resíduo (taxa + Pix)"}
                      </dt>
                      <dd className="whitespace-nowrap tabular-nums">{formatCents(modalDetalhes.money.residuoCents)}</dd>
                    </div>
                  </dl>
                  {!modalDetalhes.money.reconciles && (
                    <p className="mt-1 text-[10px] font-medium text-red-700">
                      Atenção: taxa + Pix + seguro + repasse não fecham com o valor pago. Conferir a vaga.
                    </p>
                  )}
                </div>
                <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                  <p className="text-green-700 text-xs">Freelancer recebe</p>
                  <p className="font-semibold text-green-900">
                    {formatCents(modalDetalhes.money.repasseCents)}
                  </p>
                  {modalDetalhes.money.decomposed && (
                    <p className="text-[10px] text-green-800 mt-0.5">
                      INSS a recolher à parte: {formatCents(modalDetalhes.money.inssCents)} —
                      provisionado em nome do freelancer e recolhido pela empresa
                      (guia/eSocial), fora da plataforma. Não é cobrado aqui e não sai do
                      repasse.
                    </p>
                  )}
                </div>
                {/* Situação do repasse e o "Marcar como pago por fora" (23/11/2026). No modo
                    operacional ele sobe para a linha "Pagamento:" do Titular (só Financeiro). */}
                {!quemVaiTrabalharProps?.payment && (
                  <VacancyPayoutBlock
                    vacancyId={modalDetalhes.raw.id}
                    vacancyTitle={modalDetalhes.raw.title}
                    serviceDay={modalDetalhes.data}
                    companyName={modalDetalhes.empresa}
                    freelancerName={modalDetalhes.providerName}
                    withdrawalFailed={modalDetalhes.raw.ops?.payout?.withdrawalStatus === "FAILED"}
                  />
                )}
                <div className="bg-[#f7f7f7] rounded-lg p-3">
                  <p className="text-[#737373]">Data</p>
                  <p className="font-semibold text-[#1d1d1b]">{modalDetalhes.data}</p>
                </div>
                <div className="bg-[#f7f7f7] rounded-lg p-3">
                  <p className="text-[#737373]">Horário</p>
                  <p className="font-semibold text-[#1d1d1b]">{modalDetalhes.horario}</p>
                  <VacancyClockNote />
                </div>
              </div>
              {(() => {
                const contractor = modalDetalhes.raw?.contractorId
                  ? contactOf(modalDetalhes.raw.contractorId)
                  : undefined;
                if (!contractor) return null;
                return (
                  <div className="bg-[#f7f7f7] rounded-lg p-3 space-y-2">
                    <p className="text-[#737373] text-xs font-medium uppercase tracking-wide">Contato da Empresa</p>
                    <div className="flex flex-col gap-1.5">
                      {contractor.contactPhone && (
                        <a
                          href={`tel:${contractor.contactPhone}`}
                          className="flex items-center gap-2 text-sm text-[#1d1d1b] hover:text-[#eca826] transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#737373]" />
                          {contractor.contactPhone}
                        </a>
                      )}
                      {contractor.contactEmail && (
                        <a
                          href={`mailto:${contractor.contactEmail}`}
                          className="flex items-center gap-2 text-sm text-[#1d1d1b] hover:text-[#eca826] transition-colors"
                        >
                          <Mail className="w-3.5 h-3.5 text-[#737373]" />
                          {contractor.contactEmail}
                        </a>
                      )}
                    </div>
                  </div>
                );
              })()}
              {modalDetalhes.status === "filled" && modalDetalhes.providerName && (
                <div className="bg-green-50 border border-green-200 rounded-lg p-3 space-y-2">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-green-600 flex items-center justify-center text-white text-sm font-bold">
                      {modalDetalhes.providerName.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-xs text-green-700">Freelancer alocado</p>
                      <p className="font-semibold text-green-900">{modalDetalhes.providerName}</p>
                    </div>
                  </div>
                  {(modalDetalhes.raw?.providerPhone || modalDetalhes.raw?.providerEmail) && (
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-green-200">
                      {modalDetalhes.raw.providerPhone && (
                        <a
                          href={`tel:${modalDetalhes.raw.providerPhone}`}
                          className="flex items-center gap-2 text-sm text-green-900 hover:text-green-700 transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5 text-green-700" />
                          {modalDetalhes.raw.providerPhone}
                        </a>
                      )}
                      {modalDetalhes.raw.providerEmail && (
                        <a
                          href={`mailto:${modalDetalhes.raw.providerEmail}`}
                          className="flex items-center gap-2 text-sm text-green-900 hover:text-green-700 transition-colors"
                        >
                          <Mail className="w-3.5 h-3.5 text-green-700" />
                          {modalDetalhes.raw.providerEmail}
                        </a>
                      )}
                    </div>
                  )}
                  <div className="pt-2 border-t border-green-200 space-y-2">
                    <p className="text-xs font-medium uppercase tracking-wide text-green-700 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      Chave PIX
                    </p>
                    {modalDetalhes.raw?.providerPixKeys && modalDetalhes.raw.providerPixKeys.length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        {modalDetalhes.raw.providerPixKeys.map((pix, i) => (
                          <div
                            key={`${pix.keyType}-${i}`}
                            className="flex items-center justify-between gap-2 bg-white border border-green-200 rounded-md px-2.5 py-1.5"
                          >
                            <div className="min-w-0">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-green-700 flex items-center gap-1.5">
                                {PIX_KEY_TYPE_LABELS[pix.keyType] ?? pix.keyType}
                                {pix.isDefault && (
                                  <span className="text-[9px] font-semibold uppercase tracking-wide bg-green-100 text-green-700 border border-green-200 rounded px-1.5 py-0.5">
                                    Padrão
                                  </span>
                                )}
                              </p>
                              <p className="text-sm text-green-900 truncate">{pix.keyValue}</p>
                            </div>
                            <button
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(pix.keyValue);
                                  toast.success("Chave PIX copiada.");
                                } catch {
                                  toast.error("Não foi possível copiar a chave PIX.");
                                }
                              }}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-green-700 hover:text-green-900 transition-colors shrink-0"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              Copiar
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-green-700/70">Nenhuma chave PIX cadastrada.</p>
                    )}
                  </div>
                </div>
              )}
              <div className="bg-[#f7f7f7] rounded-lg p-3 flex items-center justify-between">
                <div>
                  <p className="text-[#737373]">Status</p>
                  <div className="mt-1"><StatusBadge
                  status={displayVacancyStatus(modalDetalhes.status, modalDetalhes.bucket, faltaNaVaga)}
                /></div>
                </div>
              </div>

              {/* Para quais grupos de WhatsApp a vaga foi + reenvio (substitui o
                  antigo aviso "Vaga não divulgada": o estado vazio já diz isso). */}
              {/* Chave com prefixo: as seções por vaga (divulgação, convite, reservas e rodada de
                  seleção) são irmãs; com a mesma chave (o id da vaga), o React deixava cópias na
                  tela quando o modal mudava de forma aberto ("Divulgação nos grupos" 2, 3 vezes). */}
              <VacancyGroupBroadcastsSection
                key={`divulgacao-${modalDetalhes.id}`}
                vacancyId={modalDetalhes.id}
                record={findGroupBroadcastRecord(registrosDisparo, modalDetalhes.id)}
              />

              <VacancyDocumentsCell
                variant="full"
                vacancyId={modalDetalhes.raw?.id}
                documents={modalDetalhes.raw?.documents}
                detail={modalDetalhes.raw?.documentsDetail}
                paymentMethod={modalDetalhes.raw?.paymentMethod}
                nfseInvoice={modalDetalhes.raw?.nfseInvoice}
              />

              {modalDetalhes.raw?.id && (() => {
                const shareUrl = `https://www.freelaservicosapp.com.br/freelancer/vagas/${modalDetalhes.raw.id}`;
                return (
                  <div className="bg-[#f7f7f7] rounded-lg p-3 space-y-2">
                    <p className="text-[#737373] text-xs font-medium uppercase tracking-wide flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5" />
                      Link da vaga
                    </p>
                    <div className="flex items-center gap-2">
                      <a
                        href={shareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 truncate text-xs text-[#1d1d1b] hover:text-[#eca826] transition-colors"
                      >
                        {shareUrl}
                      </a>
                      <button
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(shareUrl);
                            toast.success("Link da vaga copiado.");
                          } catch {
                            toast.error("Nao foi possivel copiar o link.");
                          }
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#eca826] hover:text-[#d4951e] transition-colors shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copiar
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Convite só faz sentido enquanto a vaga pode receber candidato:
                  aberta e com o turno ainda por começar (a API recusa o resto). */}
              {modalDetalhes.raw?.id &&
                modalDetalhes.raw.status === "OPEN" &&
                serviceMs(modalDetalhes.raw.startTime, modalDetalhes.raw) > Date.now() && (
                  <CompatibleInviteSection
                    key={`convite-${modalDetalhes.raw.id}`}
                    vacancyId={modalDetalhes.raw.id}
                    vacancyDay={vacancyDayISO(modalDetalhes.raw.date)}
                  />
                )}

              {/* Feedbacks — contratante ↔ freelancer */}
              <VacancyFeedbacksSection feedbacks={feedbacks} loading={loadingFeedbacks} />
                </div>
              </details>
            </div>
          )}
          <DialogFooter>
            {modalDetalhes && modalDetalhes.status !== "cancelled" && faltaNaVaga && (
              <p className="w-full text-sm text-[#525252] sm:w-auto sm:flex-1 sm:self-center">
                {faltaConfirmadaNote(modalDetalhes.raw)}
              </p>
            )}
            {modalDetalhes && modalDetalhes.status !== "cancelled" && !faltaNaVaga && (
              <Button
                variant="outline"
                onClick={handleFinalizeVacancy}
                disabled={finalizeMutation.isPending}
                className="border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                title="Marca o serviço como concluído e paga o repasse (PIX) ao freelancer"
              >
                <CheckCircle2 className="w-4 h-4 mr-2" />
                Finalizar e pagar
              </Button>
            )}
            {modalDetalhes && modalDetalhes.status !== "cancelled" && !faltaNaVaga && (
              <Button
                variant="outline"
                onClick={() => {
                  setCancelTarget(modalDetalhes);
                  setCancelReason("");
                  resetCancelChoice();
                }}
                className="border-red-200 text-red-600 hover:bg-red-50"
              >
                <XCircle className="w-4 h-4 mr-2" />
                Cancelar Vaga
              </Button>
            )}
            <Button variant="outline" onClick={() => setModalDetalhesId(null)} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </VacancyClockProvider>

      {/* Modal Cancelar Vaga (admin) */}
      <Dialog
        open={!!cancelTarget}
        onOpenChange={(open) => {
          if (!open && !cancelMutation.isPending) {
            setCancelTarget(null);
            setCancelReason("");
          }
        }}
      >
        {/* Motivo + estorno + avisos passam da altura do celular: rola por dentro. */}
        <DialogContent className="max-h-[88vh] overflow-y-auto">
          <DialogClose
            onClick={() => {
              if (!cancelMutation.isPending) {
                setCancelTarget(null);
                setCancelReason("");
              }
            }}
          />
          <DialogHeader>
            <DialogTitle>Cancelar Vaga</DialogTitle>
            <DialogDescription>
              Esta ação cancela todas as candidaturas e, quando houver pagamento, aplica o estorno
              que você escolher abaixo. A ação não pode ser desfeita.
            </DialogDescription>
            {/* 02/12: o suporte cancelou a vaga inteira querendo só tirar o freelancer. O caminho do
                "Desvincular" só aparece quando ele existe e vale (há titular e a API não recusa). */}
            <p data-testid="cancelar-vaga-inteira-aviso" className="text-sm font-medium text-red-800">
              Isto cancela a VAGA INTEIRA.
              {podeSoDesvincular ? (
                <>
                  {" "}
                  Para tirar só o freelancer, volte e use &quot;Desvincular da vaga&quot; no cartão
                  dele.
                </>
              ) : null}
            </p>
          </DialogHeader>
          {cancelTarget && (
            <div className="space-y-3">
              <div className="bg-[#f7f7f7] rounded-lg p-3 text-sm">
                <p className="text-[#737373] text-xs uppercase tracking-wide">Vaga</p>
                <p className="font-semibold text-[#1d1d1b]">{cancelTarget.empresa}</p>
                <p className="text-xs text-[#737373]">
                  {cargoLabel(cancelTarget.cargo)} • {cancelTarget.data} • {cancelTarget.horario}
                </p>
              </div>
              {cancelPreview.isLoading ? (
                <p className="text-xs text-[#737373]" data-testid="cancel-preview-loading">
                  Calculando o cancelamento pela regra do contrato...
                </p>
              ) : cancelRulePreview ? (
                <CancellationRulePicker
                  preview={cancelRulePreview}
                  choice={cancelEffectiveChoice}
                  onChoice={setCancelChoice}
                  overrideReason={cancelOverrideReason}
                  onOverrideReason={setCancelOverrideReason}
                  invoiced={cancelTarget.raw.paymentMethod === "INVOICE"}
                  disabled={cancelMutation.isPending}
                />
              ) : (
                <RefundTypeSelector
                  value={cancelRefundType}
                  onChange={(v) => setCancelChoice(v)}
                  invoiced={cancelTarget.raw.paymentMethod === "INVOICE"}
                  disabled={cancelMutation.isPending}
                />
              )}
              <div>
                <label className="block text-sm font-medium text-[#1d1d1b] mb-1">
                  Motivo do cancelamento <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  rows={3}
                  placeholder="Ex.: Fraude detectada na empresa; vaga duplicada por erro; solicitacao formal da empresa via suporte..."
                  className="w-full rounded-lg border border-[#e5e5e5] px-3 py-2 text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  disabled={cancelMutation.isPending}
                />
                <p className="text-xs text-[#737373] mt-1">Minimo 5 caracteres. Ficara registrado em auditoria.</p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setCancelTarget(null);
                setCancelReason("");
              }}
              disabled={cancelMutation.isPending}
              className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]"
            >
              Voltar
            </Button>
            <Button
              onClick={handleConfirmCancel}
              disabled={
                cancelMutation.isPending ||
                cancelPreview.isLoading ||
                cancelReason.trim().length < 5 ||
                (needsOverrideReason(cancelEffectiveChoice, cancelRulePreview) &&
                  cancelOverrideReason.trim().length < 5)
              }
              className="bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
            >
              {cancelMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Processando estorno...
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 mr-2" />
                  Confirmar cancelamento
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Desvincular Freelancer (admin) */}
      <Dialog
        open={!!removeTarget}
        onOpenChange={(open) => {
          if (!open && !removeCandidacyMutation.isPending) {
            setRemoveTarget(null);
            setRemoveReason("");
          }
        }}
      >
        <DialogContent>
          <DialogClose
            onClick={() => {
              if (!removeCandidacyMutation.isPending) {
                setRemoveTarget(null);
                setRemoveReason("");
              }
            }}
          />
          <DialogHeader>
            <DialogTitle>Desvincular freelancer</DialogTitle>
            <DialogDescription>
              O freelancer será removido desta vaga e notificado. Se a vaga estava preenchida,
              ela volta a ficar aberta para novos candidatos. O pagamento da empresa e o job
              agendado são mantidos. Bloqueado se já houve check-in, job iniciado ou repasse.
            </DialogDescription>
          </DialogHeader>
          {removeTarget && (
            <div className="space-y-3">
              <div className="bg-[#f7f7f7] rounded-lg p-3 text-sm">
                <p className="text-[#737373] text-xs uppercase tracking-wide">Freelancer</p>
                <p className="font-semibold text-[#1d1d1b]">{removeTarget.providerName}</p>
              </div>
              {removeTarget.changed && (
                <p
                  role="alert"
                  data-testid="desvincular-mudou"
                  className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900"
                >
                  A vaga mudou desde que você abriu. Atualize a página.
                </p>
              )}
              {temSuplenteNaLista && (
                <p
                  data-testid="desvincular-aviso-suplente"
                  className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
                >
                  Se houver suplente que já aceitou ser chamado, ele assume a vaga na hora.
                </p>
              )}
              <div>
                <label className="block text-sm font-medium text-[#1d1d1b] mb-1">
                  Motivo (opcional)
                </label>
                <textarea
                  value={removeReason}
                  onChange={(e) => setRemoveReason(e.target.value)}
                  rows={3}
                  placeholder="Ex.: freelancer desistiu; troca solicitada pela empresa..."
                  className="w-full rounded-lg border border-[#e5e5e5] px-3 py-2 text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  disabled={removeCandidacyMutation.isPending}
                />
                <p className="text-xs text-[#737373] mt-1">Fica registrado no log.</p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setRemoveTarget(null);
                setRemoveReason("");
              }}
              disabled={removeCandidacyMutation.isPending}
              className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]"
            >
              Voltar
            </Button>
            <Button
              onClick={handleConfirmRemoveCandidacy}
              disabled={removeCandidacyMutation.isPending || !!removeTarget?.changed}
              className="bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
            >
              {removeCandidacyMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Desvinculando...
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 mr-2" />
                  Confirmar desvínculo
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Automação de mensagens do suporte (fase 2) */}
      <SupportAutoSettingsDialog
        open={autoSettingsOpen}
        onClose={() => setAutoSettingsOpen(false)}
      />

      {/* Modal Buscar Vaga por ID */}
      <Dialog
        open={modalBuscarId}
        onOpenChange={(open) => {
          if (!open) {
            setModalBuscarId(false);
            setBuscaIdInput("");
          }
        }}
      >
        <DialogContent>
          <DialogClose
            onClick={() => {
              setModalBuscarId(false);
              setBuscaIdInput("");
            }}
          />
          <DialogHeader>
            <DialogTitle>Buscar vaga por ID</DialogTitle>
            <DialogDescription>
              Informe o ID da vaga, ou o código de 8 letras do cartão, para abrir os detalhes completos.
            </DialogDescription>
          </DialogHeader>
          <div>
            <label className="block text-sm font-medium text-[#1d1d1b] mb-1">
              ID da vaga <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={buscaIdInput}
              onChange={(e) => setBuscaIdInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleBuscarPorId();
              }}
              autoFocus
              placeholder="Cole aqui o ID da vaga"
              className="w-full rounded-lg border border-[#e5e5e5] px-3 py-2 text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setModalBuscarId(false);
                setBuscaIdInput("");
              }}
              className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]"
            >
              Cancelar
            </Button>
            <Button
              onClick={() => void handleBuscarPorId()}
              disabled={abrindoVaga}
              className="bg-[#eca826] text-white hover:bg-[#d4951e]"
            >
              <Search className="w-4 h-4 mr-2" />
              {abrindoVaga ? "Buscando…" : "Buscar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <RotationReleaseHost request={rotationRelease} onClose={() => setRotationRelease(null)} />
      {acceptAuthorizing && modalDetalhesId && (
        <SupportAuthorizationDialog
          vacancyId={modalDetalhesId}
          title={`Aprovar ${acceptAuthorizing.nome} em nome da empresa?`}
          facts={[
            `${acceptAuthorizing.nome} é colocado(a) na vaga como se a empresa tivesse aceito.`,
            "Quando a vaga completa, os outros candidatos são dispensados e a empresa é avisada para pagar.",
          ]}
          done="colocação na vaga"
          confirmLabel="Colocar na vaga"
          onConfirm={async (authorization) => {
            await acceptCandidacy.mutateAsync({ candidacyId: acceptAuthorizing.candidacyId, authorization });
            toast.success(`${acceptAuthorizing.nome} foi colocado(a) na vaga. A empresa foi avisada.`);
          }}
          onClose={() => setAcceptAuthorizing(null)}
        />
      )}
    </div>
  );
}
