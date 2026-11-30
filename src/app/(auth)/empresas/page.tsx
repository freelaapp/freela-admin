"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Pencil, Star, MapPin, Phone, User, Briefcase, TrendingUp, Loader2, Trash2, ShieldAlert, UserCog, FileText, Download, CalendarDays, CalendarPlus, ShieldOff, Search, Receipt, Wallet } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { DataTable } from "@/components/shared/data-table";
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
  useAdminContractors,
  useAdminUpdateContractor,
} from "@/modules/admin/application/use-admin-contractors";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import type { ContractorItem } from "@/modules/admin/infrastructure/admin-api";
import { getContractorReport } from "@/modules/admin/infrastructure/admin-api";
import { formatSignupOrigin } from "@/modules/admin/application/signup-origin-presentation";
import { SignupOriginBadges } from "@/components/admin/signup-origin-badges";
import { generateContractorReportPdf } from "@/modules/admin/infrastructure/contractor-report-pdf";
import {
  useAdminContractorEmployee,
  useAdminContractorEmployeeMutations,
} from "@/modules/admin/application/use-admin-contractor-employee";
import { AbrirVagaDialog } from "@/components/admin/vacancy/abrir-vaga-dialog";
import { formatPhoneMask } from "@/modules/consultant/application/phone-mask";
import { resolveContactPhoneForSave } from "./_lib/contact-phone";
import {
  companyPhoneLines,
  companyPhoneSearchText,
  companyPhoneSummary,
  formatCompanyPhone,
} from "./_lib/phone-display";
import { cepError as cepErrorOf, formatCepMask } from "./_lib/cep";
import { useAdminProviders } from "@/modules/admin/application/use-admin-providers";
import {
  adminBlockProvider,
  adminUnblockProvider,
  getContractorBlockedProviders,
} from "@/modules/admin/infrastructure/blocked-providers-api";
import { formatInstantDate } from "@/lib/date.utils";
import { downloadCsv } from "@/lib/csv";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { ExcluirUsuarioPanel } from "@/components/admin/excluir-usuario-dialog";
import { PreferencesDialog } from "./_components/preferences-dialog";
import { BillingModeSummary, PaperworkSummary } from "./_components/paperwork-summary";
import { BillingBadge } from "./_components/billing-badge";
import { WhenQueryClient } from "@/components/shared/when-query-client";
import { SubjectRecordsActions } from "@/components/admin/records/subject-records-actions";
import { ContractorTermsSummaryLine } from "./_components/terms-summary";
import {
  TERMS_PENDING_FILTER_LABEL,
  isTermsPending,
  termsAcceptanceLine,
} from "@/modules/admin/application/contractor-terms-presentation";
import { GrandesRedesBadge } from "@/components/shared/grandes-redes-badge";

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

function mapContractorToRow(c: ContractorItem) {
  return {
    id: c.id,
    nome: c.companyName || c.contactName || "Sem nome",
    email: c.registrationEmail ?? "",
    _search:
      `${c.companyName ?? ""} ${c.contactName ?? ""} ${c.registrationEmail ?? ""} ${c.city ?? ""} ${c.uf ?? ""} ${companyPhoneSearchText(c)}`.toLowerCase(),
    responsavel: c.contactName,
    // Contato do responsável (ou, se vazio, o da conta rotulado). Os dois podem
    // vir em E.164 (+55...) — exibe nacional.
    telefone: companyPhoneSummary(c),
    // Cidade COM o estado: "Campinas" existe em SP e em quatro outros estados,
    // e o `uf` já vinha da API — só não chegava à tela (aparecia apenas no CSV).
    cidade: [c.city, c.uf].filter(Boolean).join("/") || "N/A",
    uf: c.uf || "",
    segmento: c.segment || "N/A",
    jobs: c.jobs,
    ticket: c.ticketMedio ? `R$ ${(c.ticketMedio / 100).toFixed(2)}` : "N/A",
    avaliacao: c.avaliacao ?? 0,
    // createdAt é instante UTC — formatInstantDate fixa Brasília.
    cadastro: c.createdAt ? formatInstantDate(c.createdAt) : "—",
    status: c.isActive ? ("active" as const) : ("inactive" as const),
    raw: c,
  };
}

type Row = ReturnType<typeof mapContractorToRow>;

/** Coluna de telefone: contato do responsável e, se for outro número, o da conta embaixo. */
function PhoneCell({ phones }: { phones: Pick<ContractorItem, "contactPhone" | "accountPhone"> }) {
  const { primary, secondary } = companyPhoneLines(phones);
  if (!primary) return <>N/A</>;
  return (
    <span className="flex flex-col">
      <span>{primary.label ? `${primary.label}: ${primary.text}` : primary.text}</span>
      {secondary && (
        <span className="text-xs text-[#737373]">
          {secondary.label}: {secondary.text}
        </span>
      )}
    </span>
  );
}

export default function EmpresasPage() {
  // Área controlada por permissão (COMPANIES); sem ela, volta para o dashboard.
  const { isChecking: isAreaChecking, allowed: isAreaAllowed } = useAreaGuard("COMPANIES");
  const { data: contractors, isLoading, isError } = useAdminContractors();
  /** Sigla do estado, ou "" para todos. */
  const [ufFiltro, setUfFiltro] = useState("");
  // Risco trabalhista F4 (A8): "Não aceitou os termos novos". Filtro local sobre o `termsAcceptance` de
  // cada item (o mesmo critério do `termsPending=true` da API), para a chamada da lista não mudar.
  const [termsPendingOnly, setTermsPendingOnly] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<ModalType>(null);
  const [selectedItem, setSelectedItem] = useState<Row | null>(null);
  const updateContractor = useAdminUpdateContractor();
  const [editForm, setEditForm] = useState({
    companyName: "",
    segment: "",
    contactName: "",
    contactPhone: "",
    contactEmail: "",
    document: "",
    city: "",
    uf: "",
    cep: "",
    street: "",
    number: "",
    neighborhood: "",
    complement: "",
  });
  const [contactPhoneError, setContactPhoneError] = useState<string | null>(null);
  const [cepError, setCepError] = useState<string | null>(null);
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");
  const [generating, setGenerating] = useState(false);

  const todasAsEmpresas: Row[] = contractors?.map(mapContractorToRow) ?? [];

  // Estados presentes na base, com a contagem. Só os que existem entram na
  // lista — um seletor com as 27 UFs faria o admin procurar entre estados
  // vazios.
  const estados = Array.from(
    todasAsEmpresas.reduce<Map<string, number>>((acc, r) => {
      if (r.uf) acc.set(r.uf, (acc.get(r.uf) ?? 0) + 1);
      return acc;
    }, new Map()),
  ).sort((a, b) => a[0].localeCompare(b[0]));

  // Só com a chave dos termos a API manda `termsAcceptance`; sem ele o filtro nem aparece.
  const hasTermsData = todasAsEmpresas.some((r) => r.raw.termsAcceptance !== undefined);
  const byUf = ufFiltro ? todasAsEmpresas.filter((r) => r.uf === ufFiltro) : todasAsEmpresas;
  const rows =
    hasTermsData && termsPendingOnly ? byUf.filter((r) => isTermsPending(r.raw.termsAcceptance)) : byUf;

  const openModal = (type: ModalType, item: Row) => {
    setModalType(type);
    setSelectedItem(item);
    setModalOpen(true);
    if (type === "edit") {
      setContactPhoneError(null);
      setCepError(null);
      setEditForm({
        companyName: item.raw.companyName ?? "",
        segment: item.raw.segment ?? "",
        contactName: item.raw.contactName ?? "",
        contactPhone: formatPhoneMask(item.raw.contactPhone ?? ""),
        contactEmail: item.raw.contactEmail ?? "",
        // CNPJ e CPF são o MESMO campo no banco (`document`) — o back devolve
        // separado só para exibir. Mandar de volta num campo só evita gravar um
        // e apagar o outro.
        document: item.raw.cnpj ?? item.raw.cpf ?? "",
        city: item.raw.city ?? "",
        uf: item.raw.uf ?? "",
        // Endereço completo: o faturado exige (CEP, rua, número, bairro, cidade, UF).
        cep: formatCepMask(item.raw.cep ?? ""),
        street: item.raw.street ?? "",
        number: item.raw.number ?? "",
        neighborhood: item.raw.neighborhood ?? "",
        complement: item.raw.complement ?? "",
      });
    }
    if (type === "report") {
      // Dia de Brasília (slice de ISO-UTC troca o dia após as 21h locais).
      const spDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
      setReportFrom(item.raw.createdAt ? spDay(new Date(item.raw.createdAt)) : "");
      setReportTo(spDay(new Date()));
    }
  };

  const handleGenerateReport = async () => {
    if (!selectedItem) return;
    setGenerating(true);
    try {
      const result = await getContractorReport(
        selectedItem.raw.id,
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

  // Exporta a base COMPLETA (ignora a busca da tabela), em CSV compatível
  // com Excel pt-BR. Números com vírgula decimal para o Excel reconhecer.
  const handleExport = () => {
    if (!contractors?.length) {
      toast.info("Nada para exportar.");
      return;
    }
    const header = [
      "Empresa",
      "Responsável",
      "E-mail (login)",
      "Contato do responsável",
      "Telefone da conta",
      "Cidade",
      "UF",
      "Segmento",
      "CNPJ",
      "CPF",
      "Origem do cadastro",
      "Jobs concluídos",
      "Ticket médio (R$)",
      "Avaliação",
      "Status",
      "Data de cadastro",
    ];
    const body = contractors.map((c) => [
      c.companyName || c.contactName || "Sem nome",
      c.contactName,
      c.registrationEmail ?? "",
      formatCompanyPhone(c.contactPhone, ""),
      formatCompanyPhone(c.accountPhone, ""),
      c.city ?? "",
      c.uf ?? "",
      c.segment ?? "",
      c.cnpj ?? "",
      c.cpf ?? "",
      formatSignupOrigin(c),
      c.jobs,
      c.ticketMedio != null ? (c.ticketMedio / 100).toFixed(2).replace(".", ",") : "",
      c.avaliacao != null ? c.avaliacao.toFixed(1).replace(".", ",") : "",
      c.isActive ? "Ativo" : "Inativo",
      c.createdAt ? formatInstantDate(c.createdAt) : "",
    ]);
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    downloadCsv(`empresas-${today}.csv`, header, body);
    toast.success(`${contractors.length} empresa(s) exportada(s).`);
  };

  const handleSaveEdit = async () => {
    if (!selectedItem) return;
    // Contato só vai quando mudou — e aí precisa passar na régua BR (fixo aceito).
    const contactPhone = resolveContactPhoneForSave(editForm.contactPhone, selectedItem.raw.contactPhone);
    if (!contactPhone.ok) {
      setContactPhoneError(contactPhone.error);
      toast.error(contactPhone.error);
      return;
    }
    // CEP incompleto não sai: iria para a fatura e a NFS-e.
    const cepProblem = cepErrorOf(editForm.cep);
    if (cepProblem) {
      setCepError(cepProblem);
      return;
    }
    try {
      await updateContractor.mutateAsync({
        id: selectedItem.id,
        payload: {
          companyName: editForm.companyName.trim() || undefined,
          segment: editForm.segment.trim() || undefined,
          contactName: editForm.contactName.trim() || undefined,
          contactPhone: contactPhone.value,
          // String vazia é intencional aqui: apagar o e-mail de contato é um
          // estado válido. Nos outros, vazio significa "não mexer".
          contactEmail: editForm.contactEmail.trim(),
          document: editForm.document.trim() || undefined,
          city: editForm.city.trim() || undefined,
          uf: editForm.uf.trim().toUpperCase() || undefined,
          cep: formatCepMask(editForm.cep) || undefined,
          street: editForm.street.trim() || undefined,
          number: editForm.number.trim() || undefined,
          neighborhood: editForm.neighborhood.trim() || undefined,
          complement: editForm.complement.trim() || undefined,
        },
      });
      toast.success("Empresa atualizada com sucesso.");
      closeModal();
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível atualizar a empresa."));
    }
  };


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
        <p className="text-red-500">Erro ao carregar empresas.</p>
      </div>
    );
  }

  const columns = [
    {
      header: "Empresa",
      accessor: (row: Row) => (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{row.nome}</span>
          <GrandesRedesBadge isGrandesRedes={row.raw.isGrandesRedes} />
          <BillingBadge company={row.raw} />
        </span>
      ),
    },
    { header: "Responsável", accessor: "responsavel" as const, className: "hidden md:table-cell" },
    {
      header: "Telefone",
      accessor: (row: Row) => <PhoneCell phones={row.raw} />,
      className: "hidden lg:table-cell",
    },
    { header: "Cidade", accessor: "cidade" as const },
    { header: "Segmento", accessor: "segmento" as const, className: "hidden md:table-cell" },
    {
      header: "Origem do cadastro",
      accessor: (row: Row) => <SignupOriginBadges source={row.raw} />,
      className: "hidden lg:table-cell",
    },
    {
      header: "Cadastro",
      accessor: "cadastro" as const,
      sortable: true,
      // ISO UTC ordena certo lexicograficamente; a célula mostra dd/mm/aaaa.
      sortAccessor: (row: Row) => row.raw.createdAt ?? "",
      className: "hidden md:table-cell",
    },
    { header: "Jobs", accessor: "jobs" as const },
    { header: "Ticket Médio", accessor: "ticket" as const, className: "hidden lg:table-cell" },
    {
      header: "Avaliação",
      accessor: (row: Row) => (
        <span className="inline-flex items-center gap-1 text-sm">
          <Star className="w-3.5 h-3.5 text-[#eca826] fill-[#eca826]" />
          {row.avaliacao > 0 ? row.avaliacao.toFixed(1) : "—"}
        </span>
      ),
    },
    {
      header: "Status",
      accessor: (row: Row) => <StatusBadge status={row.status} />,
    },
    {
      header: "Ações",
      accessor: (row: Row) => (
        <div className="flex items-center gap-1">
          <button onClick={() => openModal("view", row)} className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors" title="Ver detalhes"><Eye className="w-4 h-4" /></button>
          <button onClick={() => openModal("edit", row)} className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors" title="Editar"><Pencil className="w-4 h-4" /></button>
          <button onClick={() => openModal("preferencias", row)} disabled={!row.raw.userId} aria-label="Documentos e cobrança" className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-current" title={row.raw.userId ? "Documentos e cobrança" : "Usuário da empresa não encontrado"}><Receipt className="w-4 h-4" aria-hidden="true" /></button>
          <button onClick={() => openModal("vaga", row)} disabled={!row.raw.userId} className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-current" title={row.raw.userId ? "Abrir vaga em nome da empresa" : "Usuário da empresa não encontrado"}><CalendarPlus className="w-4 h-4" /></button>
          <button onClick={() => openModal("employee", row)} disabled={!row.raw.userId} className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-current" title={row.raw.userId ? "Gerenciar funcionário" : "Usuário da empresa não encontrado"}><UserCog className="w-4 h-4" /></button>
          <button onClick={() => openModal("blocked", row)} disabled={!row.raw.userId} className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed" title="Freelancers bloqueados"><ShieldOff className="w-4 h-4" /></button>
          <button onClick={() => openModal("report", row)} className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors" title="Gerar relatório (PDF)"><FileText className="w-4 h-4" /></button>
          <button onClick={() => openModal("delete", row)} className="p-1.5 rounded-md hover:bg-red-50 hover:text-red-600 text-red-500 cursor-pointer transition-colors" title="Excluir conta"><Trash2 className="w-4 h-4" /></button>
        </div>
      ),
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
                {selectedItem.nome} — selecione o período (por data da vaga). O PDF lista os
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
          <>
            <DialogHeader>
              <DialogTitle>Detalhes da Empresa</DialogTitle>
              <DialogDescription>Informações completas da empresa contratante.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-[#eca826]/10 flex items-center justify-center text-sm font-bold text-[#eca826]">
                  {selectedItem.nome.split(" ").map(n => n[0]).join("").slice(0, 2)}
                </div>
                <div>
                  <p className="text-base font-semibold text-[#1d1d1b]">{selectedItem.nome}</p>
                  <p className="text-sm text-[#737373]">{selectedItem.segmento}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <User className="w-4 h-4 text-[#737373]" />
                  {selectedItem.responsavel}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Phone className="w-4 h-4 text-[#737373]" />
                  {selectedItem.telefone}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <MapPin className="w-4 h-4 text-[#737373]" />
                  {selectedItem.cidade}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Briefcase className="w-4 h-4 text-[#737373]" />
                  {selectedItem.jobs > 0 ? `${selectedItem.jobs} jobs` : "—"}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <TrendingUp className="w-4 h-4 text-[#737373]" />
                  Ticket médio: {selectedItem.ticket}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Star className="w-4 h-4 text-[#eca826]" />
                  {selectedItem.avaliacao > 0 ? `${selectedItem.avaliacao.toFixed(1)} / 5.0` : "—"}
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                <User className="w-4 h-4 text-[#737373]" />
                E-mail (login): {selectedItem.raw.registrationEmail || "—"}
              </div>
              <div className="flex min-w-0 flex-wrap items-start gap-2 text-sm text-[#1d1d1b]">
                <User className="w-4 h-4 text-[#737373] mt-0.5 shrink-0" />
                <span className="shrink-0">Origem do cadastro:</span>
                <SignupOriginBadges source={selectedItem.raw} />
              </div>
              <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                <CalendarDays className="w-4 h-4 text-[#737373]" />
                Data de cadastro: {selectedItem.cadastro}
              </div>
              <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                Status: <StatusBadge status={selectedItem.status} />
              </div>
              {/* F4 (A8): o aceite da versão em vigor dos termos (só com a chave dos termos). */}
              {termsAcceptanceLine(selectedItem.raw.termsAcceptance) && (
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]" data-testid="terms-acceptance">
                  <FileText className="w-4 h-4 text-[#737373]" aria-hidden="true" />
                  {termsAcceptanceLine(selectedItem.raw.termsAcceptance)}
                </div>
              )}
              {selectedItem.raw.userId && (
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Wallet className="w-4 h-4 text-[#737373]" aria-hidden="true" />
                  <BillingModeSummary
                    contractorUserId={selectedItem.raw.userId}
                    company={selectedItem.raw}
                  />
                </div>
              )}
              {selectedItem.raw.userId && (
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Receipt className="w-4 h-4 text-[#737373]" aria-hidden="true" />
                  <PaperworkSummary contractorUserId={selectedItem.raw.userId} />
                </div>
              )}

              {/* Cadastro completo. Tudo isto já vinha da API e só aparecia no
                  CSV — quem precisava do CNPJ ou do endereço exportava a base
                  inteira para ler uma linha. */}
              <div className="space-y-2 rounded-lg border border-[#e5e5e5] p-3 text-sm">
                <CampoPerfil rotulo="Responsável" valor={selectedItem.raw.contactName || "—"} />
                <CampoPerfil
                  rotulo="Contato do responsável"
                  valor={formatCompanyPhone(selectedItem.raw.contactPhone)}
                />
                <CampoPerfil
                  rotulo="Telefone da conta"
                  valor={formatCompanyPhone(selectedItem.raw.accountPhone)}
                />
                <CampoPerfil
                  rotulo="E-mail de contato"
                  valor={selectedItem.raw.contactEmail || "—"}
                />
                <CampoPerfil rotulo="CNPJ" valor={selectedItem.raw.cnpj || "—"} />
                <CampoPerfil rotulo="CPF" valor={selectedItem.raw.cpf || "—"} />
                <CampoPerfil rotulo="Segmento" valor={selectedItem.segmento} />
                <CampoPerfil
                  rotulo="Endereço"
                  valor={
                    [
                      selectedItem.raw.street,
                      selectedItem.raw.number,
                      selectedItem.raw.neighborhood,
                      selectedItem.raw.city,
                      selectedItem.raw.uf,
                      selectedItem.raw.cep,
                    ]
                      .filter(Boolean)
                      .join(", ") || "—"
                  }
                />
                <CampoPerfil
                  rotulo="Id"
                  valor={<span className="font-mono text-xs">{selectedItem.raw.id}</span>}
                />
              </div>

              {/* F4 (A1, A5, A6): convites e respostas nas vagas da empresa, exportar registros e
                  retenção por processo. `contractorId` = o id da empresa de Empresas. */}
              <WhenQueryClient>
                <SubjectRecordsActions
                  subject={{ kind: "contractor", contractorId: selectedItem.raw.id }}
                  subjectName={selectedItem.nome}
                />
              </WhenQueryClient>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeModal} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Fechar</Button>
            </DialogFooter>
          </>
        );
      case "edit":
        return (
          <>
            <DialogHeader>
              <DialogTitle>Editar Empresa</DialogTitle>
              <DialogDescription>
                Corrige o cadastro da empresa. O e-mail de <strong>login</strong> não se muda
                aqui — use &quot;Alterar e-mail de acesso&quot;.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="nome-emp">Nome da empresa</Label>
                <Input id="nome-emp" value={editForm.companyName} onChange={(e) => setEditForm((f) => ({ ...f, companyName: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="responsavel">Responsável</Label>
                <Input id="responsavel" value={editForm.contactName} onChange={(e) => setEditForm((f) => ({ ...f, contactName: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="telefone-emp">Contato do responsável</Label>
                  <Input
                    id="telefone-emp"
                    type="tel"
                    inputMode="tel"
                    placeholder="(11) 98765-4321"
                    value={editForm.contactPhone}
                    aria-invalid={!!contactPhoneError}
                    onChange={(e) => {
                      setContactPhoneError(null);
                      setEditForm((f) => ({ ...f, contactPhone: formatPhoneMask(e.target.value) }));
                    }}
                  />
                  {contactPhoneError && <p className="text-xs text-red-600">{contactPhoneError}</p>}
                  <p className="text-xs text-[#737373]">Para mudar o telefone de login, use a tela Usuários.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email-contato">E-mail de contato</Label>
                  <Input id="email-contato" value={editForm.contactEmail} onChange={(e) => setEditForm((f) => ({ ...f, contactEmail: e.target.value }))} placeholder="recibo e aviso de vaga" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5 col-span-2">
                  <Label htmlFor="cidade-emp">Cidade</Label>
                  <Input id="cidade-emp" value={editForm.city} onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="uf-emp">UF</Label>
                  <Input id="uf-emp" value={editForm.uf} maxLength={2} onChange={(e) => setEditForm((f) => ({ ...f, uf: e.target.value.toUpperCase() }))} />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cep-emp">CEP</Label>
                  <Input
                    id="cep-emp"
                    inputMode="numeric"
                    placeholder="36000-000"
                    value={editForm.cep}
                    aria-invalid={cepError ? true : undefined}
                    aria-describedby={cepError ? "cep-emp-erro" : undefined}
                    onChange={(e) => {
                      setCepError(null);
                      setEditForm((f) => ({ ...f, cep: formatCepMask(e.target.value) }));
                    }}
                  />
                  {cepError && (
                    <p id="cep-emp-erro" role="alert" className="text-xs text-red-600">
                      {cepError}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="rua-emp">Rua</Label>
                  <Input id="rua-emp" value={editForm.street} onChange={(e) => setEditForm((f) => ({ ...f, street: e.target.value }))} />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="numero-emp">Número</Label>
                  <Input id="numero-emp" value={editForm.number} onChange={(e) => setEditForm((f) => ({ ...f, number: e.target.value }))} />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="bairro-emp">Bairro</Label>
                  <Input id="bairro-emp" value={editForm.neighborhood} onChange={(e) => setEditForm((f) => ({ ...f, neighborhood: e.target.value }))} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="complemento-emp">Complemento</Label>
                <Input id="complemento-emp" value={editForm.complement} onChange={(e) => setEditForm((f) => ({ ...f, complement: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-emp">CNPJ / CPF</Label>
                <Input id="doc-emp" value={editForm.document} onChange={(e) => setEditForm((f) => ({ ...f, document: e.target.value }))} />
                <p className="text-[11px] text-[#737373]">
                  É o mesmo campo que os gates fiscais leem — corrigir aqui destrava a
                  emissão de contrato e recibo.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="segmento">Segmento</Label>
                  <Input id="segmento" value={editForm.segment} onChange={(e) => setEditForm((f) => ({ ...f, segment: e.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ticket">Ticket Médio</Label>
                  <Input id="ticket" defaultValue={selectedItem.ticket} disabled />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeModal} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Cancelar</Button>
              <Button onClick={handleSaveEdit} disabled={updateContractor.isPending} className="bg-[#eca826] text-white hover:bg-[#d4951e]">{updateContractor.isPending ? "Salvando..." : "Salvar alterações"}</Button>
            </DialogFooter>
          </>
        );
      case "delete":
        // Exclusão pelo painel (29/09/2026): a API apaga quem não tem histórico e
        // desativa + anonimiza quem tem — a prévia diz qual antes de confirmar.
        return selectedItem.raw.userId ? (
          <ExcluirUsuarioPanel
            key={selectedItem.raw.userId}
            userId={selectedItem.raw.userId}
            displayName={selectedItem.nome}
            accountType="contractor"
            onCancel={closeModal}
            onDeleted={closeModal}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Excluir conta</DialogTitle>
              <DialogDescription>Usuário deste contratante não encontrado.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={closeModal}>Fechar</Button>
            </DialogFooter>
          </>
        );
      case "vaga": {
        // `contractorUserId` sai do próprio registro da listagem: a API admin de
        // contratantes já devolve o `userId` (dono da conta) em cada linha.
        const vacancyOwnerUserId = selectedItem.raw.userId;
        if (!vacancyOwnerUserId) {
          return (
            <>
              <DialogHeader>
                <DialogTitle>Abrir vaga</DialogTitle>
                <DialogDescription>
                  Publica uma vaga por hora em nome do contratante.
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
          <AbrirVagaDialog
          module="bars-restaurants"
            contractorUserId={vacancyOwnerUserId}
            companyName={selectedItem.nome}
            contractorCity={selectedItem.raw.city || null}
            cityOptions={(contractors ?? []).map((c) => c.city).filter(Boolean)}
            onClose={closeModal}
          />
        );
      }
      case "blocked": {
        const contractorUserId = selectedItem.raw.userId;
        if (!contractorUserId) return null;
        return (
          <BlockedManager
            contractorUserId={contractorUserId}
            companyName={selectedItem.nome}
            onClose={closeModal}
          />
        );
      }
      case "preferencias": {
        // Burocracias e cobrança são da conta do DONO (User.id), não do registro
        // da empresa: mesma chave de carteira e funcionário.
        const ownerUserId = selectedItem.raw.userId;
        if (!ownerUserId) return null;
        return (
          <PreferencesDialog
            key={ownerUserId}
            contractorUserId={ownerUserId}
            companyName={selectedItem.nome}
            companyDocument={selectedItem.raw.cnpj}
            // Sem o campo (API anterior), nenhuma frase sobre o bloqueio.
            blockEnabled={selectedItem.raw.billingStanding?.blockEnabled}
            onClose={closeModal}
            // "Corrigir cadastro" (aba Cobrança): troca para o "Editar Empresa".
            onEditCompany={() => openModal("edit", selectedItem)}
          />
        );
      }
      case "employee": {
        const ownerUserId = selectedItem.raw.userId;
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
            companyName={selectedItem.nome}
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
        description="Empresas contratantes do módulo Bares & Restaurantes (Freela em Casa fica fora desta lista)"
        action={
          <Button
            onClick={handleExport}
            className="bg-[#eca826] text-white hover:bg-[#d4951e] font-medium"
          >
            <Download className="w-4 h-4 mr-2" />
            Exportar Excel
          </Button>
        }
      />
      <WhenQueryClient>
        <ContractorTermsSummaryLine />
      </WhenQueryClient>
      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder="Buscar por empresa, e-mail ou cidade..."
        searchKey="_search"
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="uf-filter" className="text-xs font-medium text-[#737373]">
              Estado:
            </label>
            <select
              id="uf-filter"
              value={ufFiltro}
              onChange={(e) => setUfFiltro(e.target.value)}
              className="rounded-lg border border-[#e5e5e5] bg-white px-3 py-1.5 text-xs font-medium text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
            >
              <option value="">Todos ({todasAsEmpresas.length})</option>
              {estados.map(([uf, total]) => (
                <option key={uf} value={uf}>
                  {uf} ({total})
                </option>
              ))}
            </select>
            {hasTermsData && (
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#1d1d1b]">
                <input
                  type="checkbox"
                  checked={termsPendingOnly}
                  onChange={(e) => setTermsPendingOnly(e.target.checked)}
                />
                {TERMS_PENDING_FILTER_LABEL}
              </label>
            )}
          </div>
        }
      />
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
          para este contratante. Candidatura já aceita continua visível.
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
