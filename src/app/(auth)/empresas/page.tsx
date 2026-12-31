"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Pencil, Star, MapPin, Phone, User, Briefcase, TrendingUp, Loader2, Trash2, ShieldAlert, UserCog, FileText, CalendarDays, CalendarPlus, ShieldOff, Search, Receipt, Wallet } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { type Column } from "@/components/shared/data-table";
import { describeActiveFilters, ServerDataTable, type ServerFilter } from "@/components/shared/server-data-table";
import { ExportButton } from "@/components/shared/export-button";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  useContractorCounters,
  useContractorsPage,
  useRefreshContractorCounters,
} from "@/modules/admin/application/use-admin-contractors";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { getContractorReport } from "@/modules/admin/infrastructure/admin-api";
import { SignupOriginBadges } from "@/components/admin/signup-origin-badges";
import { generateContractorReportPdf } from "@/modules/admin/infrastructure/contractor-report-pdf";
import {
  useAdminContractorEmployee,
  useAdminContractorEmployeeMutations,
} from "@/modules/admin/application/use-admin-contractor-employee";
import {
  companyPhoneLines,
  companyPhoneSummary,
  formatCompanyPhone,
} from "./_lib/phone-display";
import { useAdminProviders } from "@/modules/admin/application/use-admin-providers";
import {
  adminBlockProvider,
  adminUnblockProvider,
  getContractorBlockedProviders,
} from "@/modules/admin/infrastructure/blocked-providers-api";
import { formatInstantDate } from "@/lib/date.utils";
import {
  exportContractors,
  type ContractorRow,
} from "@/modules/admin/infrastructure/admin-lists-api";
import type { ListNoun } from "@/modules/shared/domain/server-list-texts";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { ExcluirUsuarioPanel } from "@/components/admin/excluir-usuario-dialog";
import { PreferencesDialog } from "./_components/preferences-dialog";
import { EditContractorPanel } from "./_components/edit-contractor-panel";
import { BillingModeSummary, PaperworkSummary } from "./_components/paperwork-summary";
import { BillingBadge } from "./_components/billing-badge";
import { WhenQueryClient } from "@/components/shared/when-query-client";
import { SubjectRecordsActions } from "@/components/admin/records/subject-records-actions";
import { ContractorTermsSummaryLine } from "./_components/terms-summary";
import {
  TERMS_PENDING_FILTER_LABEL,
  termsAcceptanceLine,
} from "@/modules/admin/application/contractor-terms-presentation";
import { GrandesRedesBadge } from "@/components/shared/grandes-redes-badge";
import { formatRating } from "@/lib/rating";
import { ContractorDetail } from "./_components/contractor-detail";
import { OpenVacancy } from "./_components/open-vacancy";

type ModalType =
  | "view"
  | "edit"
  | "delete"
  | "employee"
  | "report"
  | "blocked"
  | "vaga"
  | "preferencias"
  | null;

const NOUN: ListNoun = { one: "empresa", many: "empresas", gender: "f", the: "as empresas" };
const PERSONAL_DATA = "nome do responsável, e-mail de login, telefones, cidade, CNPJ e CPF";

/** O mesmo nome que a API usa para ordenar: fantasia e, na falta, o responsável. */
const nameOf = (c: { companyName: string | null; contactName: string | null }) =>
  c.companyName?.trim() || c.contactName?.trim() || "Sem nome";

const cityOf = (c: { city: string | null; uf: string | null }) => [c.city, c.uf].filter(Boolean).join("/") || "N/A";

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Coluna de telefone: contato do responsável e, se for outro número, o da conta embaixo. */
function PhoneCell({ phones }: { phones: Pick<ContractorRow, "contactPhone" | "accountPhone"> }) {
  const { primary, secondary } = companyPhoneLines({ ...phones, contactPhone: phones.contactPhone ?? "" });
  if (!primary) return <>N/A</>;
  return (
    <span className="flex flex-col text-xs font-normal text-[#525252]">
      <span>{primary.label ? `${primary.label}: ${primary.text}` : primary.text}</span>
      {secondary && (
        <span>
          {secondary.label}: {secondary.text}
        </span>
      )}
    </span>
  );
}

export default function EmpresasPage() {
  // Área controlada por permissão (COMPANIES); sem ela, volta para o dashboard.
  const { isChecking: isAreaChecking, allowed: isAreaAllowed } = useAreaGuard("COMPANIES");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<ModalType>(null);
  const [selectedItem, setSelectedItem] = useState<ContractorRow | null>(null);
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");
  const [generating, setGenerating] = useState(false);

  const openModal = (type: ModalType, item: ContractorRow) => {
    setModalType(type);
    setSelectedItem(item);
    setModalOpen(true);
    if (type === "report") {
      // Dia de Brasília (slice de ISO-UTC troca o dia após as 21h locais).
      const spDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
      setReportFrom(item.createdAt ? spDay(new Date(item.createdAt)) : "");
      setReportTo(spDay(new Date()));
    }
  };

  const handleGenerateReport = async () => {
    if (!selectedItem) return;
    setGenerating(true);
    try {
      const result = await getContractorReport(
        selectedItem.id,
        reportFrom || undefined,
        reportTo || undefined,
      );
      const hired = result.rows.filter((r) => r.candidacy_status === "ACCEPTED").length;
      if (hired === 0) {
        toast.info("Nenhum freelancer contratado no período selecionado.");
        return;
      }
      generateContractorReportPdf(result, {
        from: reportFrom || undefined,
        to: reportTo || undefined,
      });
      toast.success(`Relatório gerado (${hired} contratado${hired > 1 ? "s" : ""}).`);
      closeModal();
    } catch (e) {
      toast.error(getAxiosErrorMessage(e) || "Não foi possível gerar o relatório.");
    } finally {
      setGenerating(false);
    }
  };

  const closeModal = () => {
    setModalOpen(false);
    setModalType(null);
    setSelectedItem(null);
  };

  const action = (
    label: string,
    Icon: typeof Eye,
    onClick: () => void,
    { disabledTitle, danger }: { disabledTitle?: string | false; danger?: boolean } = {},
  ) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={disabledTitle || label}
      disabled={!!disabledTitle}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[#e5e5e5] px-2 text-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1d1d1b] disabled:opacity-40 disabled:cursor-not-allowed md:h-8 md:w-8 md:border-0 md:px-0 ${
        danger ? "text-red-600 hover:bg-red-50" : "text-[#1d1d1b] hover:bg-[#eca826]/10"
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="md:sr-only">{label}</span>
    </button>
  );

  const columns: Column<ContractorRow>[] = [
    {
      header: "Empresa",
      mobile: "title",
      sortKey: "name",
      sortLabels: { asc: "Nome: A a Z", desc: "Nome: Z a A" },
      accessor: (row) => (
        <span className="block">
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{nameOf(row)}</span>
            <GrandesRedesBadge isGrandesRedes={row.isGrandesRedes} />
            <BillingBadge company={row} />
          </span>
          {row.segment && <span className="block text-xs font-normal text-[#525252]">{row.segment}</span>}
        </span>
      ),
    },
    {
      header: "Responsável",
      accessor: (row) => (
        <span className="block">
          <span className="block">{row.contactName || "—"}</span>
          <PhoneCell phones={row} />
        </span>
      ),
    },
    { header: "Cidade/UF", accessor: cityOf },
    { header: "Origem do cadastro", mobile: "more", accessor: (row) => <SignupOriginBadges source={row} /> },
    {
      header: "Cadastro",
      mobile: "more",
      sortKey: "createdAt",
      sortLabels: { asc: "Mais antigas primeiro", desc: "Mais novas primeiro" },
      // createdAt é instante UTC: formatInstantDate fixa Brasília.
      accessor: (row) => formatInstantDate(row.createdAt),
    },
    {
      header: "Vagas · Valor médio",
      mobile: "more",
      headerTitle:
        "Serviços concluídos da empresa e a média do valor da vaga nesses serviços (Bares e Restaurantes).",
      accessor: (row) =>
        `${row.jobs} ${row.jobs === 1 ? "vaga" : "vagas"}${row.ticketMedio ? ` · ${money(row.ticketMedio)}` : ""}`,
    },
    {
      header: "Nota",
      mobile: "more",
      headerTitle: "Média das notas que os freelancers deram a esta empresa.",
      accessor: (row) => (
        <span className="inline-flex items-center gap-1 text-sm">
          <Star aria-hidden="true" className="w-3.5 h-3.5 text-[#eca826] fill-[#eca826]" />
          {row.avaliacao ? formatRating(row.avaliacao) : "—"}
        </span>
      ),
    },
    { header: "Situação", accessor: (row) => <StatusBadge status={row.isActive ? "active" : "inactive"} /> },
    {
      header: "Ações",
      accessor: (row) => {
        const noOwner = !row.userId && "Usuário da empresa não encontrado";
        return (
          <div className="flex flex-wrap gap-1 md:w-36">
            {action("Ver detalhes", Eye, () => openModal("view", row))}
            {action("Editar", Pencil, () => openModal("edit", row))}
            {action("Documentos e cobrança", Receipt, () => openModal("preferencias", row), { disabledTitle: noOwner })}
            {action("Abrir vaga em nome da empresa", CalendarPlus, () => openModal("vaga", row), { disabledTitle: noOwner })}
            {action("Gerenciar funcionário", UserCog, () => openModal("employee", row), { disabledTitle: noOwner })}
            {action("Freelancers bloqueados", ShieldOff, () => openModal("blocked", row), { disabledTitle: noOwner })}
            {action("Gerar relatório (PDF)", FileText, () => openModal("report", row))}
            {action("Excluir conta", Trash2, () => openModal("delete", row), { danger: true })}
          </div>
        );
      },
    },
  ];

  const renderModalContent = () => {
    if (!selectedItem) return null;

    switch (modalType) {
      case "report":
        return (
          <>
            <DialogHeader>
              <DialogTitle>Gerar relatório de contratados</DialogTitle>
              <DialogDescription>
                {nameOf(selectedItem)} — selecione o período (por data da vaga). O PDF lista os
                freelancers contratados com nome, CPF, vaga, data, valor do repasse, taxa e valor pago.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="report-from">De</Label>
                  <Input id="report-from" type="date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="report-to">Até</Label>
                  <Input id="report-to" type="date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} />
                </div>
              </div>
              <p className="text-xs text-[#737373]">
                Deixe as datas como estão para cobrir desde a entrada da empresa até hoje.
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeModal} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Cancelar</Button>
              <Button onClick={handleGenerateReport} disabled={generating} className="bg-[#eca826] hover:bg-[#d8961f] text-white">
                {generating ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Gerando...</> : "Gerar PDF"}
              </Button>
            </DialogFooter>
          </>
        );
      case "view":
        return (
          <ContractorDetail
            key={`view-${selectedItem.id}`}
            id={selectedItem.id}
            title="Detalhes da Empresa"
            companyName={nameOf(selectedItem)}
            onClose={closeModal}
          >
          {(full) => (
          <>
            <DialogHeader>
              <DialogTitle>Detalhes da Empresa</DialogTitle>
              <DialogDescription>Informações completas da empresa.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-[#eca826]/10 flex items-center justify-center text-sm font-bold text-[#eca826]">
                  {nameOf(full).split(" ").map(n => n[0]).join("").slice(0, 2)}
                </div>
                <div>
                  <p className="text-base font-semibold text-[#1d1d1b]">{nameOf(full)}</p>
                  <p className="text-sm text-[#737373]">{full.segment || "N/A"}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <User className="w-4 h-4 text-[#737373]" />
                  {full.contactName}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Phone className="w-4 h-4 text-[#737373]" />
                  {companyPhoneSummary(full)}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <MapPin className="w-4 h-4 text-[#737373]" />
                  {cityOf(full)}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Briefcase className="w-4 h-4 text-[#737373]" />
                  {full.jobs > 0 ? `${full.jobs} ${full.jobs === 1 ? "vaga feita" : "vagas feitas"}` : "—"}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <TrendingUp className="w-4 h-4 text-[#737373]" />
                  Valor médio por vaga: {full.ticketMedio ? money(full.ticketMedio) : "N/A"}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Star className="w-4 h-4 text-[#eca826]" />
                  {full.avaliacao ? `${formatRating(full.avaliacao)} / 5,0` : "—"}
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                <User className="w-4 h-4 text-[#737373]" />
                E-mail (login): {full.registrationEmail || "—"}
              </div>
              <div className="flex min-w-0 flex-wrap items-start gap-2 text-sm text-[#1d1d1b]">
                <User className="w-4 h-4 text-[#737373] mt-0.5 shrink-0" />
                <span className="shrink-0">Origem do cadastro:</span>
                <SignupOriginBadges source={full} />
              </div>
              <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                <CalendarDays className="w-4 h-4 text-[#737373]" />
                Data de cadastro: {full.createdAt ? formatInstantDate(full.createdAt) : "—"}
              </div>
              <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                Situação: <StatusBadge status={full.isActive ? "active" : "inactive"} />
              </div>
              {/* F4 (A8): o aceite da versão em vigor dos termos (só com a chave dos termos). */}
              {termsAcceptanceLine(full.termsAcceptance) && (
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]" data-testid="terms-acceptance">
                  <FileText className="w-4 h-4 text-[#737373]" aria-hidden="true" />
                  {termsAcceptanceLine(full.termsAcceptance)}
                </div>
              )}
              {full.userId && (
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Wallet className="w-4 h-4 text-[#737373]" aria-hidden="true" />
                  <BillingModeSummary
                    contractorUserId={full.userId}
                    company={full}
                  />
                </div>
              )}
              {full.userId && (
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Receipt className="w-4 h-4 text-[#737373]" aria-hidden="true" />
                  <PaperworkSummary contractorUserId={full.userId} />
                </div>
              )}

              {/* Documento, e-mail e endereço só existem no detalhe, lido ao abrir. */}
              <div className="space-y-2 rounded-lg border border-[#e5e5e5] p-3 text-sm">
                <p className="font-medium text-[#1d1d1b]">Cadastro completo</p>
                <CampoPerfil rotulo="Responsável" valor={full.contactName || "—"} />
                <CampoPerfil
                  rotulo="Contato do responsável"
                  valor={formatCompanyPhone(full.contactPhone)}
                />
                <CampoPerfil
                  rotulo="Telefone da conta"
                  valor={formatCompanyPhone(full.accountPhone)}
                />
                <CampoPerfil
                  rotulo="E-mail de contato"
                  valor={full.contactEmail || "—"}
                />
                <CampoPerfil rotulo="CNPJ" valor={full.cnpj || "—"} />
                <CampoPerfil rotulo="CPF" valor={full.cpf || "—"} />
                <CampoPerfil rotulo="Segmento" valor={full.segment || "N/A"} />
                <CampoPerfil
                  rotulo="Endereço"
                  valor={
                    [
                      full.street,
                      full.number,
                      full.neighborhood,
                      full.city,
                      full.uf,
                      full.cep,
                    ]
                      .filter(Boolean)
                      .join(", ") || "—"
                  }
                />
                <CampoPerfil
                  rotulo="Id"
                  valor={<span className="font-mono text-xs">{full.id}</span>}
                />
              </div>

              {/* F4 (A1, A5, A6): convites e respostas nas vagas da empresa, exportar registros e
                  retenção por processo. `contractorId` = o id da empresa de Empresas. */}
              <WhenQueryClient>
                <SubjectRecordsActions
                  subject={{ kind: "contractor", contractorId: full.id }}
                  subjectName={nameOf(full)}
                />
              </WhenQueryClient>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeModal} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Fechar</Button>
            </DialogFooter>
          </>
          )}
          </ContractorDetail>
        );
      case "edit":
        // "Editar Empresa" (componente próprio desde o lote de 01/12, item 7: também abre em
        // "Endereços a conferir"). Com a chave da API ligada, mostra o local no mapa depois de salvar.
        return (
          <ContractorDetail
            key={`edit-${selectedItem.id}`}
            id={selectedItem.id}
            title="Editar Empresa"
            companyName={nameOf(selectedItem)}
            onClose={closeModal}
            submitLabel="Salvar alterações"
          >
          {(full) => (
          <EditContractorPanel
            key={full.id}
            contractor={full}
            onClose={closeModal}
            locationExtra={() => (
              <p className="text-xs text-[#737373]">
                Para fixar o local à mão, abra{" "}
                <Link href="/enderecos-a-conferir" className="font-medium text-[#8a5300] underline">
                  Endereços a conferir
                </Link>{" "}
                (no menu, quando a função estiver ligada).
              </p>
            )}
          />
          )}
          </ContractorDetail>
        );
      case "delete":
        // Exclusão pelo painel (29/09/2026): a API apaga quem não tem histórico e
        // desativa + anonimiza quem tem — a prévia diz qual antes de confirmar.
        return selectedItem.userId ? (
          <ExcluirUsuarioPanel
            key={selectedItem.userId}
            userId={selectedItem.userId}
            displayName={nameOf(selectedItem)}
            accountType="contractor"
            onCancel={closeModal}
            onDeleted={closeModal}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Excluir conta</DialogTitle>
              <DialogDescription>Usuário desta empresa não encontrado.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={closeModal}>Fechar</Button>
            </DialogFooter>
          </>
        );
      case "vaga": {
        // `contractorUserId` sai do próprio registro da listagem: a API admin de
        // contratantes já devolve o `userId` (dono da conta) em cada linha.
        const vacancyOwnerUserId = selectedItem.userId;
        if (!vacancyOwnerUserId) {
          return (
            <>
              <DialogHeader>
                <DialogTitle>Abrir vaga</DialogTitle>
                <DialogDescription>
                  Publica uma vaga por hora em nome da empresa.
                </DialogDescription>
              </DialogHeader>
              <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-50 border border-amber-100">
                <ShieldAlert className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
                <p className="text-sm text-amber-700">
                  Usuário desta empresa não encontrado. Não é possível abrir uma vaga em nome dela.
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={closeModal} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Fechar</Button>
              </DialogFooter>
            </>
          );
        }
        return (
          <OpenVacancy
            contractorUserId={vacancyOwnerUserId}
            companyName={nameOf(selectedItem)}
            city={selectedItem.city || null}
            onClose={closeModal}
          />
        );
      }
      case "blocked": {
        const contractorUserId = selectedItem.userId;
        if (!contractorUserId) return null;
        return (
          <BlockedManager
            contractorUserId={contractorUserId}
            companyName={nameOf(selectedItem)}
            onClose={closeModal}
          />
        );
      }
      case "preferencias": {
        // Burocracias e cobrança são da conta do DONO (User.id), não do registro
        // da empresa: mesma chave de carteira e funcionário.
        const ownerUserId = selectedItem.userId;
        if (!ownerUserId) return null;
        return (
          <ContractorDetail
            key={`preferencias-${selectedItem.id}`}
            id={selectedItem.id}
            title="Documentos e cobrança"
            companyName={nameOf(selectedItem)}
            onClose={closeModal}
          >
          {(full) => (
          <PreferencesDialog
            key={ownerUserId}
            contractorUserId={ownerUserId}
            companyName={nameOf(selectedItem)}
            companyDocument={full.cnpj}
            // Planos novos: sem os campos da tabela nova, a tela é a de hoje.
            company={full}
            // Sem o campo (API anterior), nenhuma frase sobre o bloqueio.
            blockEnabled={full.billingStanding?.blockEnabled}
            onClose={closeModal}
            // "Corrigir cadastro" (aba Cobrança): troca para o "Editar Empresa".
            onEditCompany={() => openModal("edit", selectedItem)}
          />
          )}
          </ContractorDetail>
        );
      }
      case "employee": {
        const ownerUserId = selectedItem.userId;
        if (!ownerUserId) {
          return (
            <>
              <DialogHeader>
                <DialogTitle>Gerenciar funcionário</DialogTitle>
                <DialogDescription>
                  Credencial compartilhada da equipe da empresa, restrita ao fluxo de vagas.
                </DialogDescription>
              </DialogHeader>
              <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-50 border border-amber-100">
                <ShieldAlert className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
                <p className="text-sm text-amber-700">
                  Usuário desta empresa não encontrado. Não é possível gerenciar a credencial de funcionário.
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={closeModal} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Fechar</Button>
              </DialogFooter>
            </>
          );
        }
        return (
          <EmployeeManager
            ownerUserId={ownerUserId}
            companyName={nameOf(selectedItem)}
            onClose={closeModal}
          />
        );
      }
      default:
        return null;
    }
  };

  if (isAreaChecking || !isAreaAllowed) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Empresas"
        description="Empresas do módulo Bares & Restaurantes (Freela em Casa fica fora desta lista)"
      />
      <WhenQueryClient>
        <ContractorTermsSummaryLine />
      </WhenQueryClient>
      <Suspense>
        <ContractorsTable columns={columns} />
      </Suspense>
      <Dialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        className={modalType === "preferencias" ? "max-w-xl" : undefined}
      >
        {/* Todo modal desta tela rola por dentro: "Detalhes da Empresa" e os
            outros passam da altura do celular e sumiam com o X e os botões. */}
        <DialogContent className="relative max-h-[88vh] overflow-y-auto">
          <DialogClose onClick={closeModal} />
          {renderModalContent()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * A lista em páginas, com os filtros e a busca no banco. Os diálogos ficam na página, e não na
 * linha: virar o celular troca a tabela por cartões.
 */
function ContractorsTable({ columns }: { columns: Column<ContractorRow>[] }) {
  const table = useContractorsPage();
  const counters = useContractorCounters();
  const refreshCounters = useRefreshContractorCounters();
  const data = counters.data;
  const { uf, termsPending } = table.filters;
  const searching = !!table.search.applied;

  // Chave dos termos desligada: a API ignora o filtro, então ele sai também da tela.
  const termsOff = data?.termsPending === null;
  useEffect(() => {
    if (termsOff && termsPending) table.setFilter("termsPending", undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `table` muda a cada render
  }, [termsOff, termsPending]);

  // As contagens são da base inteira: com busca ou outro filtro, não bateriam com a lista.
  const states = data?.byUf ?? [];
  const options = states.map((s) => ({
    value: s.uf,
    label: s.uf,
    count: searching || termsPending ? undefined : s.count,
  }));
  if (uf && !states.some((s) => s.uf === uf)) options.push({ value: uf, label: uf, count: undefined });

  const filters: ServerFilter[] = [
    {
      kind: "select",
      key: "uf",
      label: "Estado",
      allLabel: "Todos",
      options,
      hint: data && !searching && !termsPending ? "Números contados na base inteira." : undefined,
    },
  ];
  if (!termsOff && (data || termsPending)) {
    filters.push({
      kind: "toggle",
      key: "termsPending",
      label: TERMS_PENDING_FILTER_LABEL,
      onValue: "true",
      count: searching || uf ? undefined : (data?.termsPending ?? undefined),
    });
  }

  return (
    <>
      {counters.isError && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
          <p role="alert" className="text-sm text-red-700">
            Não conseguimos carregar as contagens. Sem elas, os filtros por estado e dos termos ficam de fora.
          </p>
          <Button type="button" variant="outline" onClick={refreshCounters} className="h-11 md:h-9">
            Tentar de novo
          </Button>
        </div>
      )}
      <ServerDataTable
        table={{
          ...table,
          refresh: (mode) => {
            refreshCounters();
            return table.refresh(mode);
          },
        }}
        columns={columns}
        noun={NOUN}
        caption="Empresas de Bares e Restaurantes"
        search={{
          placeholder: "Empresa, responsável, cidade ou e-mail",
          hint: "Só números procuram CNPJ, CPF ou telefone, pelo começo (telefone com DDD).",
          phone: true,
        }}
        filters={filters}
        empty={{ title: "Nenhuma empresa ainda.", text: "Quando uma empresa se cadastrar, aparece aqui." }}
        actions={
          // O arquivo sai da API com os filtros, a busca e a ordem da tela.
          <ExportButton
            download={(signal) =>
              exportContractors({ ...table.filters, q: table.search.applied?.term, sort: table.sort }, signal)
            }
            noun={NOUN}
            total={table.error === "first" ? null : table.total}
            activeFilters={[
              ...(table.search.applied ? [{ label: "Busca", value: table.search.applied.term }] : []),
              ...describeActiveFilters(filters, table.filters),
            ]}
            personalData={PERSONAL_DATA}
            recorded
            updating={table.isFiltering}
          />
        }
      />
    </>
  );
}

function EmployeeManager({
  ownerUserId,
  companyName,
  onClose,
}: {
  ownerUserId: string;
  companyName: string;
  onClose: () => void;
}) {
  const { data: employee, isLoading, isError } = useAdminContractorEmployee(ownerUserId, true);
  const { create, update, rotate, remove } = useAdminContractorEmployeeMutations(ownerUserId);

  // form de criação
  const [createForm, setCreateForm] = useState({ loginEmail: "", password: "", label: "" });
  // troca de senha
  const [newPassword, setNewPassword] = useState("");
  // confirmação de remoção
  const [confirmRemove, setConfirmRemove] = useState(false);

  const handleCreate = async () => {
    const loginEmail = createForm.loginEmail.trim();
    const password = createForm.password;
    const label = createForm.label.trim();
    if (!loginEmail) {
      toast.error("Informe o e-mail de login.");
      return;
    }
    if (password.length < 6) {
      toast.error("A senha deve ter no mínimo 6 caracteres.");
      return;
    }
    try {
      await create.mutateAsync({ loginEmail, password, label: label || undefined });
      toast.success("Credencial de funcionário criada.");
      setCreateForm({ loginEmail: "", password: "", label: "" });
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível criar a credencial."));
    }
  };

  const handleToggleActive = async () => {
    if (!employee) return;
    try {
      await update.mutateAsync({ isActive: !employee.isActive });
      toast.success(employee.isActive ? "Credencial desativada." : "Credencial ativada.");
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível atualizar a credencial."));
    }
  };

  const handleRotate = async () => {
    if (newPassword.length < 6) {
      toast.error("A nova senha deve ter no mínimo 6 caracteres.");
      return;
    }
    try {
      await rotate.mutateAsync(newPassword);
      toast.success("Senha atualizada.");
      setNewPassword("");
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível trocar a senha."));
    }
  };

  const handleRemove = async () => {
    try {
      await remove.mutateAsync();
      toast.success("Credencial removida.");
      setConfirmRemove(false);
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível remover a credencial."));
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Gerenciar funcionário — {companyName}</DialogTitle>
        <DialogDescription>
          Credencial compartilhada da equipe da empresa, restrita ao fluxo de vagas.
        </DialogDescription>
      </DialogHeader>

      {isLoading ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
        </div>
      ) : isError ? (
        <div className="flex items-start gap-3 p-3 rounded-lg bg-red-50 border border-red-100">
          <ShieldAlert className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
          <p className="text-sm text-red-700">Erro ao carregar a credencial de funcionário.</p>
        </div>
      ) : !employee ? (
        <div className="space-y-4">
          <p className="text-sm text-[#737373]">
            Esta empresa ainda não possui uma credencial de funcionário. Crie uma abaixo.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="emp-email">E-mail de login</Label>
            <Input
              id="emp-email"
              type="email"
              value={createForm.loginEmail}
              onChange={(e) => setCreateForm((f) => ({ ...f, loginEmail: e.target.value }))}
              placeholder="equipe@empresa.com.br"
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="emp-password">Senha (mín. 6 caracteres)</Label>
            <Input
              id="emp-password"
              type="password"
              value={createForm.password}
              onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
              autoComplete="new-password"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="emp-label">Apelido (opcional)</Label>
            <Input
              id="emp-label"
              value={createForm.label}
              onChange={(e) => setCreateForm((f) => ({ ...f, label: e.target.value }))}
              placeholder="Ex.: Equipe de salão"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={create.isPending} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Cancelar</Button>
            <Button onClick={handleCreate} disabled={create.isPending} className="bg-[#eca826] text-white hover:bg-[#d4951e]">
              {create.isPending ? (<><Loader2 className="w-4 h-4 mr-2 animate-spin" />Criando...</>) : "Criar"}
            </Button>
          </DialogFooter>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>E-mail de login</Label>
              <p className="text-sm text-[#1d1d1b] break-all">{employee.loginEmail ?? "—"}</p>
            </div>
            <div className="space-y-1.5">
              <Label>Apelido</Label>
              <p className="text-sm text-[#1d1d1b]">{employee.label ?? "—"}</p>
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <div>
                <StatusBadge status={employee.isActive ? "active" : "inactive"} />
              </div>
            </div>
          </div>

          <div className="border-t border-[#e5e5e5] pt-4 space-y-1.5">
            <Label htmlFor="emp-new-password">Trocar senha (mín. 6 caracteres)</Label>
            <div className="flex items-center gap-2">
              <Input
                id="emp-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Nova senha"
              />
              <Button
                onClick={handleRotate}
                disabled={rotate.isPending || newPassword.length < 6}
                className="bg-[#eca826] text-white hover:bg-[#d4951e] shrink-0"
              >
                {rotate.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Trocar senha"}
              </Button>
            </div>
          </div>

          <div className="border-t border-[#e5e5e5] pt-4 flex flex-col gap-3">
            <Button
              variant="outline"
              onClick={handleToggleActive}
              disabled={update.isPending}
              className="border-[#e5e5e5] text-[#1d1d1b] hover:bg-[#f7f7f7]"
            >
              {update.isPending ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Atualizando...</>
              ) : employee.isActive ? "Desativar" : "Ativar"}
            </Button>

            {confirmRemove ? (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-red-50 border border-red-100">
                <ShieldAlert className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
                <div className="flex-1 text-sm text-red-700">
                  <p className="font-medium">Remover credencial?</p>
                  <p className="mt-1">A equipe perderá o acesso compartilhado ao fluxo de vagas.</p>
                  <div className="mt-3 flex items-center gap-2">
                    <Button
                      onClick={handleRemove}
                      disabled={remove.isPending}
                      className="bg-red-600 text-white hover:bg-red-700"
                    >
                      {remove.isPending ? (<><Loader2 className="w-4 h-4 mr-2 animate-spin" />Removendo...</>) : "Confirmar remoção"}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setConfirmRemove(false)}
                      disabled={remove.isPending}
                      className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]"
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <Button
                variant="destructive"
                onClick={() => setConfirmRemove(true)}
                disabled={remove.isPending}
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Remover credencial
              </Button>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Fechar</Button>
          </DialogFooter>
        </div>
      )}
    </>
  );
}
/**
 * Gestão dos freelancers bloqueados de um contratante (em nome dele — ex.:
 * pedido via suporte). Bloqueio silencioso: o freelancer não fica sabendo e
 * as candidaturas dele deixam de aparecer para este contratante; candidatura
 * já ACEITA nunca é escondida.
 */
function BlockedManager({
  contractorUserId,
  companyName,
  onClose,
}: {
  contractorUserId: string;
  companyName: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: blocked, isLoading, isError } = useQuery({
    queryKey: ["admin", "blocked-providers", contractorUserId],
    queryFn: () => getContractorBlockedProviders(contractorUserId),
  });

  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);
  const { data: providersPage, isFetching: searching } = useAdminProviders(
    debounced.length >= 2 ? { page: 1, limit: 20, search: debounced } : { page: 1, limit: 1 },
  );
  const candidates = debounced.length >= 2 ? (providersPage?.data ?? []) : [];
  const blockedIds = new Set((blocked ?? []).map((b) => b.providerGlobalId));

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["admin", "blocked-providers", contractorUserId] });

  const blockMutation = useMutation({
    mutationFn: (providerGlobalId: string) =>
      adminBlockProvider({ contractorUserId, providerGlobalId }),
    onSuccess: invalidate,
  });
  const unblockMutation = useMutation({
    mutationFn: (providerGlobalId: string) =>
      adminUnblockProvider(contractorUserId, providerGlobalId),
    onSuccess: invalidate,
  });

  const handleBlock = async (providerGlobalId: string, name: string | null) => {
    try {
      await blockMutation.mutateAsync(providerGlobalId);
      toast.success(`${name ?? "Freelancer"} bloqueado para ${companyName}.`);
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível bloquear."));
    }
  };
  const handleUnblock = async (providerGlobalId: string, name: string | null) => {
    try {
      await unblockMutation.mutateAsync(providerGlobalId);
      toast.success(`${name ?? "Freelancer"} desbloqueado.`);
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível desbloquear."));
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Freelancers bloqueados — {companyName}</DialogTitle>
        <DialogDescription>
          Bloqueio silencioso: o freelancer não fica sabendo e as candidaturas dele não aparecem
          para esta empresa. Candidatura já aceita continua visível.
        </DialogDescription>
      </DialogHeader>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
        </div>
      ) : isError ? (
        <p className="py-4 text-center text-sm text-red-500">Erro ao carregar a lista.</p>
      ) : (
        <div className="space-y-4">
          <div>
            <Label className="mb-1.5 block">Bloqueados ({blocked?.length ?? 0})</Label>
            {!blocked || blocked.length === 0 ? (
              <p className="text-sm text-[#737373]">Nenhum freelancer bloqueado.</p>
            ) : (
              <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {blocked.map((b) => (
                  <li
                    key={b.providerGlobalId}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#f7f7f7] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#1d1d1b]">
                        {b.name ?? "Freelancer"}
                      </p>
                      {b.blockedAt && (
                        <p className="text-xs text-[#737373]">
                          desde {formatInstantDate(b.blockedAt)}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      onClick={() => handleUnblock(b.providerGlobalId, b.name)}
                      disabled={unblockMutation.isPending}
                      className="h-7 border-[#e5e5e5] px-2 text-xs text-[#1d1d1b] hover:bg-white"
                    >
                      Desbloquear
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-[#e5e5e5] pt-4">
            <Label htmlFor="block-search" className="mb-1.5 block">
              Bloquear um freelancer
            </Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a3a3a3]" />
              <Input
                id="block-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, e-mail ou telefone…"
                className="pl-9"
              />
            </div>
            {debounced.length >= 2 && (
              <ul className="mt-2 max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {searching && candidates.length === 0 ? (
                  <li className="py-2 text-center text-xs text-[#737373]">Buscando…</li>
                ) : candidates.length === 0 ? (
                  <li className="py-2 text-center text-xs text-[#737373]">
                    Nenhum freelancer encontrado.
                  </li>
                ) : (
                  candidates.map((p) => {
                    const already = p.providerGlobalId
                      ? blockedIds.has(p.providerGlobalId)
                      : false;
                    return (
                      <li
                        key={p.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#e5e5e5] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#1d1d1b]">
                            {p.name ?? "Sem nome"}
                          </p>
                          <p className="truncate text-xs text-[#737373]">
                            {[p.city, p.uf].filter(Boolean).join("/") || "—"}
                          </p>
                        </div>
                        <Button
                          onClick={() => p.providerGlobalId && handleBlock(p.providerGlobalId, p.name)}
                          disabled={!p.providerGlobalId || already || blockMutation.isPending}
                          title={
                            !p.providerGlobalId
                              ? "Cadastro sem identidade global — não é possível bloquear"
                              : already
                                ? "Já bloqueado"
                                : undefined
                          }
                          className="h-7 bg-red-500 px-2 text-xs text-white hover:bg-red-600 disabled:opacity-50"
                        >
                          {already ? "Bloqueado" : "Bloquear"}
                        </Button>
                      </li>
                    );
                  })
                )}
              </ul>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={onClose} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Fechar</Button>
          </DialogFooter>
        </div>
      )}
    </>
  );
}

/** Linha rótulo → valor do cadastro. Mesma forma da tela de freelancers, para
 *  os dois perfis se lerem do mesmo jeito. */
function CampoPerfil({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#f2f2f2] pb-1.5 last:border-0 last:pb-0">
      <span className="shrink-0 text-[#737373]">{rotulo}</span>
      <span className="text-right text-[#1d1d1b]">{valor}</span>
    </div>
  );
}
