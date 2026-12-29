"use client";

import { useEffect, useMemo, useState } from "react";
import { Eye, Pencil, Ban, History, Star, Briefcase, MapPin, Phone, User, Award, ShieldAlert, Loader2, ChevronLeft, ChevronRight, Trash2, ArrowUpCircle, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { OrientationStatusBadge } from "@/components/admin/orientation/orientation-status-badge";
import type { OrientationStatus } from "@/modules/admin/infrastructure/orientation-api";
import { OrientationProviderSection } from "@/components/admin/orientation/orientation-provider-section";
import { PixKeyReplaceSection } from "@/components/admin/provider/pix-key-replace-section";
import { CompletenessCard } from "./_components/completeness-card";
import { ProviderRotationSection } from "./_components/rotation-section";
import { SubjectRecordsActions } from "@/components/admin/records/subject-records-actions";
import { FichaLink } from "@/components/admin/records/ficha-link";
import { ProviderReputationNote } from "./_components/reputation-note";
import { StatusCountsStrip } from "./_components/status-counts-strip";
import { BanReasonFields } from "./_components/ban-reason-fields";
import { accessFormError } from "@/modules/admin/application/freelancer-access-presentation";
import { useProvidersStatusCounts } from "@/modules/admin/application/use-providers-status-counts";
import {
  ACCOUNT_HINT,
  ACCOUNT_LABEL,
  DELETION_BAN_HINT,
  statusFilterOptions,
  suspensionTagText,
} from "@/modules/admin/application/freelancers-status-presentation";
import type { ProviderStatusFilter } from "@/modules/admin/infrastructure/admin-api";
import { DataTable } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { SignupOriginBadges } from "@/components/admin/signup-origin-badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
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
  useAdminProviders,
  useAdminBanFreelancer,
  useProvidersFilterOptions,
  useClearLowPriority,
} from "@/modules/admin/application/use-admin-providers";
import { useAdminUpdateProvider } from "@/modules/admin/application/use-admin-update-provider";
import { useCitiesCatalog } from "@/modules/admin/application/use-cities-catalog";
import { useCatalogRoles } from "@/modules/admin/application/use-admin-catalog";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import {
  useExportProviders,
  formatCargo,
  type ExportProvidersFilters,
} from "@/modules/admin/application/use-export-providers";
import type { ProviderHistoryItem } from "@/modules/admin/infrastructure/admin-api";
import { getProviderHistory } from "@/modules/admin/infrastructure/admin-api";
import {
  providerSignupDate,
  type ProviderExportItem,
  EXPORT_MAX_ROWS,
} from "@/modules/admin/infrastructure/providers-export-api";
import { ExportButton } from "@/components/shared/export-button";
import {
  AuthorProfileDialog,
  AuthorAvatar,
  type AuthorProfile,
} from "@/components/shared/author-profile-dialog";
import { formatVacancyDate, formatInstantDate } from "@/lib/date.utils";
import { formatPhoneBr } from "@/lib/utils";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { ExcluirUsuarioPanel } from "@/components/admin/excluir-usuario-dialog";
import { useDebounced } from "@/modules/shared/application/use-debounced";

type ModalType = "view" | "edit" | "ban" | "history" | "cargos" | "delete" | null;
const PAGE_SIZE = 100;

/** As 27 unidades federativas — trava o campo UF do formulário de edição. */
const BRAZILIAN_UFS: { uf: string; name: string }[] = [
  { uf: "AC", name: "Acre" },
  { uf: "AL", name: "Alagoas" },
  { uf: "AP", name: "Amapá" },
  { uf: "AM", name: "Amazonas" },
  { uf: "BA", name: "Bahia" },
  { uf: "CE", name: "Ceará" },
  { uf: "DF", name: "Distrito Federal" },
  { uf: "ES", name: "Espírito Santo" },
  { uf: "GO", name: "Goiás" },
  { uf: "MA", name: "Maranhão" },
  { uf: "MT", name: "Mato Grosso" },
  { uf: "MS", name: "Mato Grosso do Sul" },
  { uf: "MG", name: "Minas Gerais" },
  { uf: "PA", name: "Pará" },
  { uf: "PB", name: "Paraíba" },
  { uf: "PR", name: "Paraná" },
  { uf: "PE", name: "Pernambuco" },
  { uf: "PI", name: "Piauí" },
  { uf: "RJ", name: "Rio de Janeiro" },
  { uf: "RN", name: "Rio Grande do Norte" },
  { uf: "RS", name: "Rio Grande do Sul" },
  { uf: "RO", name: "Rondônia" },
  { uf: "RR", name: "Roraima" },
  { uf: "SC", name: "Santa Catarina" },
  { uf: "SP", name: "São Paulo" },
  { uf: "SE", name: "Sergipe" },
  { uf: "TO", name: "Tocantins" },
];

function mapProviderToRow(p: ProviderExportItem) {
  // Data de cadastro = criação da CONTA (shared.users). Se a API ainda não
  // mandar o campo, cai na criação do perfil B&R — e a célula avisa disso.
  const signup = providerSignupDate(p);
  return {
    id: p.id,
    nome: p.name || (p.jobTitle ? `Profissional (${p.jobTitle})` : "Sem nome"),
    // formatPhoneBr: phone vem em E.164 (+55...) — exibe nacional
    telefone: p.phone ? formatPhoneBr(p.phone) : "N/A",
    cidade: p.city || "N/A",
    estado: p.uf || "N/A",
    cargo: p.jobTitle || "N/A",
    cargos: p.services ?? [],
    avaliacao: p.avaliacao ?? 0,
    trabalhos: p.trabalhos,
    // banned vem de shared.users (o ban não toca o perfil BR) — sem ele o
    // banido aparecia "Ativo". Ausente = API antiga → cai no isActive.
    banned: p.banned === true,
    // D5, fatia B: com a API nova, a situação da conta (quem pediu exclusão deixa de sair como
    // "Bloqueado"). Ausente = API antiga → o rótulo de antes.
    accountStatus: p.accountStatus ?? null,
    suspensionTag: p.accountStatus ? suspensionTagText(p.suspension) : null,
    status: p.banned
      ? ("blocked" as const)
      : p.isActive
        ? ("active" as const)
        : ("inactive" as const),
    // Null-safe: API antiga não manda o campo → ausente = prioridade normal.
    lowPriority: p.lowPriority === true,
    lowPrioritySince: p.lowPrioritySince ?? null,
    score: p.score,
    cadastro: signup.value,
    cadastroIsConta: signup.isAccount,
    raw: p,
  };
}

type Row = ReturnType<typeof mapProviderToRow>;

/** No histórico, quem avaliou o freelancer é sempre o contratante. */
function historyToAuthor(job: ProviderHistoryItem): AuthorProfile {
  return {
    name: job.authorName ?? "Contratante",
    role: "CONTRACTOR",
    avatarUrl: job.authorAvatarUrl ?? null,
    companyName: job.authorCompanyName ?? null,
    email: job.authorEmail ?? null,
    phone: job.authorPhone ?? null,
    city: job.authorCity ?? null,
    uf: job.authorUf ?? null,
  };
}

function FilterSelect({
  value,
  onChange,
  options,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  options: (string | { value: string; label: string })[];
  placeholder: string;
}) {
  const normalized = options.map((opt) =>
    typeof opt === "string" ? { value: opt, label: opt } : opt,
  );
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`h-9 px-3 pr-8 rounded-lg bg-[#f7f7f7] border-none text-sm focus:outline-none focus:ring-2 focus:ring-[#eca826]/30 cursor-pointer ${
        value ? "text-[#1d1d1b]" : "text-[#a3a3a3]"
      }`}
    >
      <option value="">{placeholder}</option>
      {normalized.map((opt) => (
        <option key={opt.value} value={opt.value} className="text-[#1d1d1b]">
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export default function FreelancersPage() {
  // Área controlada por permissão (FREELANCERS); sem ela, volta para o dashboard.
  const { isChecking: isAreaChecking, allowed: isAreaAllowed } = useAreaGuard("FREELANCERS");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 300);
  const [estadoFilter, setEstadoFilter] = useState("");
  const [cidadeFilter, setCidadeFilter] = useState("");
  const [cargoFilter, setCargoFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [prioridadeFilter, setPrioridadeFilter] = useState<"" | "low" | "normal">("");
  const [orientationFilter, setOrientationFilter] = useState("");

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, estadoFilter, cidadeFilter, cargoFilter, statusFilter, prioridadeFilter, orientationFilter]);

  // Filtros aplicados no servidor — os mesmos da listagem e da exportação.
  const serverFilters = {
    search: debouncedSearch || undefined,
    uf: estadoFilter || undefined,
    city: cidadeFilter || undefined,
    service: cargoFilter || undefined,
    status: (statusFilter as ProviderStatusFilter) || undefined,
    orientation: (orientationFilter as OrientationStatus) || undefined,
    priority: prioridadeFilter || undefined,
  } satisfies ExportProvidersFilters;

  const { data, isLoading, isError, isFetching, isPlaceholderData } = useAdminProviders({
    page,
    limit: PAGE_SIZE,
    ...serverFilters,
  });
  const { data: filterOptions } = useProvidersFilterOptions();
  // D5, fatia B: contadores e filtros novos só com a API nova (a antiga responde 404 na rota).
  const statusCounts = useProvidersStatusCounts(isAreaAllowed);
  const newStatusApi =
    Boolean(statusCounts.data) || (data?.data ?? []).some((p) => p.accountStatus !== undefined);
  const { data: catalogRoles } = useCatalogRoles();
  const { data: citiesCatalog } = useCitiesCatalog();

  // Rótulo de cargo pelo NOME do catálogo (slug `jardinagem` → "Jardineiro"), e
  // não pelo title-case do slug ("Jardinagem"). Inclui os aliases, então a
  // grafia antiga ainda no banco (`jardineiro`) também vira "Jardineiro" — assim
  // o painel bate com o rótulo que o freelancer vê no app. Fallback: title-case.
  const roleNameBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const role of catalogRoles ?? []) {
      map.set(role.slug, role.name);
      for (const alias of role.aliases ?? []) map.set(alias, role.name);
    }
    return map;
  }, [catalogRoles]);
  const cargoLabel = (slug: string) => roleNameBySlug.get(slug) ?? formatCargo(slug);
  const { download: downloadProviders } = useExportProviders();

  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<ModalType>(null);
  const updateProvider = useAdminUpdateProvider();
  const [editForm, setEditForm] = useState({
    jobTitle: "",
    city: "",
    uf: "",
    services: [] as string[],
  });
  const [selectedItem, setSelectedItem] = useState<Row | null>(null);
  const [historyData, setHistoryData] = useState<ProviderHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedAuthor, setSelectedAuthor] = useState<AuthorProfile | null>(null);
  const banFreelancer = useAdminBanFreelancer();
  // D5, fatia C3: motivo (lista fixa) e nota interna do banir/desbanir.
  const [banReason, setBanReason] = useState("");
  const [banNote, setBanNote] = useState("");
  const [banError, setBanError] = useState<string | null>(null);
  const clearLowPriority = useClearLowPriority();

  const rows: Row[] = (data?.data ?? []).map(mapProviderToRow);
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const fromIndex = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const toIndex = Math.min(page * PAGE_SIZE, total);

  const estadoOptions = filterOptions?.ufs ?? [];
  const cidadeOptions = filterOptions?.cities ?? [];
  const cargoOptions = (filterOptions?.services ?? []).map((value) => ({
    value,
    label: cargoLabel(value),
  }));
  // O que o diálogo da planilha escreve: os mesmos filtros que vão para a API.
  const exportFilterLabels = [
    { label: "Busca", value: debouncedSearch },
    { label: "Estado", value: estadoFilter },
    { label: "Cidade", value: cidadeFilter },
    { label: "Cargo", value: cargoFilter && cargoLabel(cargoFilter) },
    { label: newStatusApi ? "Situação" : "Status", value: statusFilterOptions(newStatusApi).find((o) => o.value === statusFilter)?.label ?? "" },
    { label: "Prioridade", value: prioridadeFilter && (prioridadeFilter === "low" ? "Baixa" : "Normal") },
    { label: "Orientação", value: orientationFilter && ({ PENDING: "Pendente", APPROVED: "Liberado", REJECTED: "Não liberado" }[orientationFilter] ?? orientationFilter) },
  ].filter((f) => f.value);

  // Catálogo IBGE agrupado por UF — é o que trava a cidade do formulário de
  // edição a um valor oficial em vez de texto livre (fonte dos typos).
  const citiesByUf = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const c of citiesCatalog ?? []) {
      const list = map.get(c.uf);
      if (list) list.push(c.name);
      else map.set(c.uf, [c.name]);
    }
    for (const list of map.values()) list.sort((a, b) => a.localeCompare(b, "pt-BR"));
    return map;
  }, [citiesCatalog]);

  // Cidades disponíveis para o UF selecionado no formulário de edição. Se o
  // cadastro já tem uma cidade que não está no catálogo (dado legado/typo
  // antigo), ela entra como primeira opção — abrir o modal não pode apagar
  // silenciosamente o valor salvo.
  const editCityOptions = useMemo(() => {
    const base = citiesByUf.get(editForm.uf) ?? [];
    if (editForm.city && !base.includes(editForm.city)) {
      return [editForm.city, ...base];
    }
    return base;
  }, [citiesByUf, editForm.uf, editForm.city]);

  const openModal = async (type: ModalType, item: Row) => {
    setModalType(type);
    setSelectedItem(item);
    setModalOpen(true);
    setBanReason("");
    setBanNote("");
    setBanError(null);
    if (type === "edit") {
      setEditForm({
        jobTitle: item.raw.jobTitle ?? "",
        city: item.raw.city ?? "",
        uf: item.raw.uf ?? "",
        services: item.raw.services ?? [],
      });
    }
    if (type === "history") {
      setHistoryLoading(true);
      setHistoryData([]);
      try {
        const data = await getProviderHistory(item.id);
        setHistoryData(data);
      } catch {
        setHistoryData([]);
      } finally {
        setHistoryLoading(false);
      }
    }
  };

  const closeModal = () => {
    setModalOpen(false);
    setModalType(null);
    setSelectedItem(null);
  };

  /**
   * Salva a correção do cadastro.
   *
   * O cargo é o campo que importa: com o filtro por função ligado, freelancer
   * com a lista vazia não vê vaga nenhuma no app — e até aqui a única forma de
   * consertar era UPDATE no banco de produção.
   */
  const handleSaveEdit = async () => {
    if (!selectedItem) return;
    try {
      await updateProvider.mutateAsync({
        userId: selectedItem.raw.userId,
        payload: {
          jobTitle: editForm.jobTitle.trim() || undefined,
          city: editForm.city.trim() || undefined,
          uf: editForm.uf.trim().toUpperCase() || undefined,
          // Array vazio é intencional: tirar todos os cargos é uma escolha
          // possível, e `undefined` significaria "não mexer".
          services: editForm.services,
        },
      });
      toast.success("Cadastro do freelancer atualizado nos dois módulos.");
      closeModal();
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível atualizar o cadastro."));
    }
  };

  const toggleEditService = (value: string) =>
    setEditForm((f) => ({
      ...f,
      services: f.services.includes(value)
        ? f.services.filter((s) => s !== value)
        : [...f.services, value],
    }));

  const handleConfirmBan = async () => {
    if (!selectedItem) return;
    const userId = selectedItem.raw.userId;
    if (!userId) {
      toast.error("Usuário deste freelancer não encontrado.");
      return;
    }
    const unban = selectedItem.banned;
    const invalid = accessFormError(!unban, banReason, banNote);
    setBanError(invalid);
    if (invalid) return;
    try {
      await banFreelancer.mutateAsync({
        userId,
        banned: !unban,
        reason: banReason,
        ...(banNote.trim() ? { note: banNote.trim() } : {}),
      });
      toast.success(
        unban
          ? `${selectedItem.nome} foi desbanido — o login está liberado de novo.`
          : `${selectedItem.nome} foi banido — não consegue mais entrar na plataforma.`,
      );
      closeModal();
    } catch (err) {
      toast.error(
        getAxiosErrorMessage(
          err,
          unban ? "Não foi possível desbanir o freelancer." : "Não foi possível banir o freelancer.",
        ),
      );
    }
  };

  const handleRestorePriority = (row: Row) => {
    const userId = row.raw.userId;
    if (!userId) {
      toast.error("Usuário deste freelancer não encontrado.");
      return;
    }
    if (!confirm("Restaurar a prioridade normal deste freelancer?")) return;
    clearLowPriority.mutate({ userId });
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
        <p className="text-red-500">Erro ao carregar freelancers.</p>
      </div>
    );
  }

  const columns = [
    {
      header: "",
      accessor: (row: Row) => (
        <div className="w-8 h-8 rounded-full bg-[#eca826]/10 flex items-center justify-center text-xs font-semibold text-[#eca826]">
          {row.nome.split(" ").map(n => n[0]).join("").slice(0, 2)}
        </div>
      ),
      className: "w-12",
      mobile: "hide" as const,
    },
    { header: "Nome", accessor: "nome" as const, sortable: true, sortAccessor: (row: Row) => row.nome },
    { header: "Telefone", accessor: "telefone" as const, className: "hidden md:table-cell" },
    { header: "Cidade", accessor: "cidade" as const, className: "hidden lg:table-cell", sortable: true, sortAccessor: (row: Row) => row.cidade },
    { header: "Estado", accessor: "estado" as const, className: "hidden lg:table-cell", sortable: true, sortAccessor: (row: Row) => row.estado },
    {
      header: "Cargos",
      accessor: (row: Row) =>
        row.cargos.length === 0 ? (
          <span className="text-[#a3a3a3]">—</span>
        ) : (
          <button
            onClick={() => openModal("cargos", row)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#eca826]/10 text-[#b87d12] text-xs font-medium hover:bg-[#eca826]/20 cursor-pointer transition-colors"
            title="Ver cargos disponíveis"
          >
            <Briefcase className="w-3.5 h-3.5" />
            {row.cargos.length} {row.cargos.length === 1 ? "cargo" : "cargos"}
          </button>
        ),
      sortable: true,
      sortAccessor: (row: Row) => row.cargos.length,
    },
    {
      header: "Avaliação",
      accessor: (row: Row) => (
        <span className="inline-flex items-center gap-1 text-sm">
          <Star className="w-3.5 h-3.5 text-[#eca826] fill-[#eca826]" />
          {row.avaliacao > 0 ? row.avaliacao.toFixed(1) : "—"}
        </span>
      ),
      sortable: true,
      sortAccessor: (row: Row) => row.avaliacao,
    },
    { header: "Trabalhos", accessor: "trabalhos" as const, className: "hidden lg:table-cell", sortable: true, sortAccessor: (row: Row) => row.trabalhos },
    {
      // Origem da CONTA (indicação, campanha, UTM, Google/Apple, app/site/importação).
      // API antiga não manda `signupOrigin` → "—".
      header: "Origem",
      accessor: (row: Row) => <SignupOriginBadges source={row.raw} />,
      className: "hidden lg:table-cell",
    },
    {
      // "Cadastro" = criação da CONTA do usuário. Se a API antiga não mandar
      // esse campo, mostramos a criação do perfil B&R com o rótulo explícito
      // no tooltip — nunca chamando de "cadastro" algo que é outra coisa.
      header: "Cadastro",
      accessor: (row: Row) =>
        row.cadastro ? (
          <span
            className="inline-flex items-center gap-1.5 text-sm text-[#1d1d1b] whitespace-nowrap"
            title={
              row.cadastroIsConta
                ? `Conta criada em ${formatInstantDate(row.cadastro)}`
                : `Perfil de Bares & Restaurantes criado em ${formatInstantDate(row.cadastro)} (data da conta indisponível)`
            }
          >
            <CalendarDays className="w-3.5 h-3.5 text-[#a3a3a3]" />
            {formatInstantDate(row.cadastro)}
            {!row.cadastroIsConta && <span className="text-[#a3a3a3]">*</span>}
          </span>
        ) : (
          <span className="text-[#a3a3a3]">—</span>
        ),
      className: "hidden lg:table-cell",
      sortable: true,
      sortAccessor: (row: Row) => (row.cadastro ? new Date(row.cadastro) : null),
    },
    {
      // Situação na aula obrigatória; API antiga sem o campo → "—".
      header: "Orientação",
      accessor: (row: Row) => <OrientationStatusBadge status={row.raw.orientationStatus} />,
      className: "hidden lg:table-cell",
    },
    {
      header: newStatusApi ? "Conta" : "Status",
      accessor: (row: Row) =>
        row.accountStatus ? (
          <div className="flex flex-col items-start gap-1">
            <span
              title={ACCOUNT_HINT[row.accountStatus]}
              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                row.accountStatus === "ACTIVE"
                  ? "bg-green-50 text-green-700"
                  : row.accountStatus === "BANNED"
                    ? "bg-red-50 text-red-700"
                    : row.accountStatus === "DELETION_REQUESTED"
                      ? "bg-amber-50 text-amber-800"
                      : "bg-[#f0f0f0] text-[#525252]"
              }`}
            >
              {ACCOUNT_LABEL[row.accountStatus]}
            </span>
            {row.suspensionTag && (
              <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                {row.suspensionTag}
              </span>
            )}
          </div>
        ) : (
          <StatusBadge status={row.status} />
        ),
      sortable: true,
      sortAccessor: (row: Row) => row.accountStatus ?? row.status,
    },
    {
      header: "Prioridade",
      accessor: (row: Row) =>
        row.lowPriority ? (
          <span
            className="inline-flex items-center px-2.5 py-1 rounded-full bg-red-50 text-red-600 border border-red-100 text-xs font-medium"
            title={
              row.lowPrioritySince
                ? `Em baixa prioridade desde ${formatInstantDate(row.lowPrioritySince)}`
                : "Em baixa prioridade"
            }
          >
            Baixa
          </span>
        ) : (
          <span className="text-xs text-[#a3a3a3]">Normal</span>
        ),
      sortable: true,
      sortAccessor: (row: Row) => (row.lowPriority ? 1 : 0),
    },
    {
      header: "Score",
      accessor: (row: Row) => (
        <span className={`text-sm font-semibold ${row.trabalhos === 0 && !row.avaliacao ? "text-[#a3a3a3]" : row.score >= 80 ? "text-green-500" : row.score >= 60 ? "text-[#eca826]" : "text-red-500"}`}>
          {row.trabalhos === 0 && !row.avaliacao ? "—" : row.score}
        </span>
      ),
      sortable: true,
      sortAccessor: (row: Row) => row.score,
    },
    {
      header: "Ações",
      accessor: (row: Row) => (
        <div className="flex items-center gap-1">
          <button onClick={() => openModal("view", row)} className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors" title="Ver perfil"><Eye className="w-4 h-4" /></button>
          <button onClick={() => openModal("edit", row)} className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors" title="Editar"><Pencil className="w-4 h-4" /></button>
          {row.accountStatus === "DELETION_REQUESTED" ? (
            // D5, fatia B: quem pediu exclusão não pode ser banido nem desbanido (a API recusa o
            // desbanir com 409: devolveria o login no meio da carência da exclusão).
            <button disabled aria-label={DELETION_BAN_HINT} className="p-1.5 rounded-md text-[#d4d4d4] cursor-not-allowed" title={DELETION_BAN_HINT}><Ban className="w-4 h-4" /></button>
          ) : (
            <button onClick={() => openModal("ban", row)} className={`p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors ${row.banned ? "text-red-500" : ""}`} title={row.banned ? "Desbanir" : "Bloquear"}><Ban className="w-4 h-4" /></button>
          )}
          <button onClick={() => openModal("history", row)} className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors" title="Histórico"><History className="w-4 h-4" /></button>
          {row.lowPriority && (
            <button
              onClick={() => handleRestorePriority(row)}
              disabled={clearLowPriority.isPending}
              className="p-1.5 rounded-md hover:bg-[#eca826]/10 hover:text-[#eca826] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              title="Restaurar prioridade"
            >
              <ArrowUpCircle className="w-4 h-4" />
            </button>
          )}
          <button onClick={() => openModal("delete", row)} className="p-1.5 rounded-md hover:bg-red-50 hover:text-red-600 text-red-500 cursor-pointer transition-colors" title="Excluir conta"><Trash2 className="w-4 h-4" /></button>
        </div>
      ),
    },
  ];

  const renderModalContent = () => {
    if (!selectedItem) return null;

    switch (modalType) {
      case "view":
        return (
          <>
            <DialogHeader>
              <DialogTitle>Detalhes do Freelancer</DialogTitle>
              <DialogDescription>Informações completas do perfil selecionado.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-[#eca826]/10 flex items-center justify-center text-sm font-bold text-[#eca826]">
                  {selectedItem.nome.split(" ").map(n => n[0]).join("").slice(0, 2)}
                </div>
                <div>
                  <p className="text-base font-semibold text-[#1d1d1b]">{selectedItem.nome}</p>
                  <p className="text-sm text-[#737373]">{selectedItem.cargo}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Phone className="w-4 h-4 text-[#737373]" />
                  {selectedItem.telefone}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <MapPin className="w-4 h-4 text-[#737373]" />
                  {selectedItem.cidade}
                  {selectedItem.estado !== "N/A" && ` - ${selectedItem.estado}`}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Star className="w-4 h-4 text-[#eca826]" />
                  {selectedItem.avaliacao > 0 ? `${selectedItem.avaliacao.toFixed(1)} / 5.0` : "—"}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Briefcase className="w-4 h-4 text-[#737373]" />
                  {selectedItem.trabalhos > 0 ? `${selectedItem.trabalhos} trabalhos` : "—"}
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <Award className="w-4 h-4 text-[#737373]" />
                  Score: <span className={selectedItem.trabalhos === 0 && !selectedItem.avaliacao ? "text-[#a3a3a3]" : selectedItem.score >= 80 ? "text-green-500" : selectedItem.score >= 60 ? "text-[#eca826]" : "text-red-500"}>{selectedItem.trabalhos === 0 && !selectedItem.avaliacao ? "—" : selectedItem.score}</span>
                  {/* F4 (A2): com REPUTATION_FAULT_ONLY_ENABLED, a frase da nota (só com `faultOnly`). */}
                  <ProviderReputationNote providerGlobalId={selectedItem.raw.providerGlobalId} />
                </div>
                <div className="flex items-center gap-2 text-sm text-[#1d1d1b]">
                  <User className="w-4 h-4 text-[#737373]" />
                  {selectedItem.accountStatus ? (
                    <span title={ACCOUNT_HINT[selectedItem.accountStatus]} className="inline-flex rounded-full bg-[#f0f0f0] px-2 py-0.5 text-xs font-semibold text-[#1d1d1b]">
                      Conta: {ACCOUNT_LABEL[selectedItem.accountStatus]}
                      {selectedItem.suspensionTag ? ` · ${selectedItem.suspensionTag}` : ""}
                    </span>
                  ) : (
                    <StatusBadge status={selectedItem.status} />
                  )}
                </div>
              </div>

              {/* O resto do cadastro. Tudo isto JÁ vinha da API e a tela
                  descartava — quem precisava do e-mail ou das funções abria o
                  banco. */}
              <div className="space-y-2 rounded-lg border border-[#e5e5e5] p-3 text-sm">
                <CampoPerfil rotulo="E-mail" valor={selectedItem.raw.email ?? "—"} />
                <CampoPerfil
                  rotulo="Cadastro"
                  valor={selectedItem.raw.createdAt ? formatInstantDate(selectedItem.raw.createdAt) : "—"}
                />
                <CampoPerfil
                  rotulo="Funções"
                  valor={
                    selectedItem.raw.services?.length ? (
                      <span className="flex flex-wrap justify-end gap-1">
                        {selectedItem.raw.services.map((s) => (
                          <span
                            key={s}
                            className="rounded-full bg-[#f7f7f7] px-2 py-0.5 text-xs text-[#737373]"
                          >
                            {s}
                          </span>
                        ))}
                      </span>
                    ) : (
                      "—"
                    )
                  }
                />
                {selectedItem.raw.bio?.trim() && (
                  <CampoPerfil
                    rotulo="Bio"
                    valor={<span className="text-xs text-[#737373]">{selectedItem.raw.bio}</span>}
                  />
                )}
                {selectedItem.raw.lowPriority && (
                  <CampoPerfil
                    rotulo="Baixa prioridade"
                    valor={
                      <span className="text-red-600">
                        sim
                        {selectedItem.raw.lowPrioritySince
                          ? ` · desde ${formatInstantDate(selectedItem.raw.lowPrioritySince)}`
                          : ""}
                      </span>
                    }
                  />
                )}
                {selectedItem.raw.banned && (
                  <CampoPerfil rotulo="Conta" valor={<span className="text-red-600">banida</span>} />
                )}
                <CampoPerfil
                  rotulo="Id"
                  valor={<span className="font-mono text-xs">{selectedItem.raw.id}</span>}
                />
                {selectedItem.raw.providerGlobalId && (
                  <CampoPerfil
                    rotulo="Id global"
                    valor={
                      <span className="font-mono text-xs">{selectedItem.raw.providerGlobalId}</span>
                    }
                  />
                )}
              </div>

              <ProviderRotationSection providerGlobalId={selectedItem.raw.providerGlobalId} />

              {/* Risco trabalhista F4 (A1, A5, A6): convites e respostas, exportar registros e
                  retenção por processo. Sem a chave dos registros, os convites dizem que o registro
                  ainda não está ligado e o resto não aparece. */}
              {selectedItem.raw.providerGlobalId && (
                <SubjectRecordsActions
                  subject={{ kind: "provider", providerGlobalId: selectedItem.raw.providerGlobalId }}
                  subjectName={selectedItem.nome}
                />
              )}

              {/* Chave Pix pelo suporte: quem não consegue cadastrar pelo app ou
                  teve o repasse recusado por chave inexistente. */}
              {selectedItem.raw.providerGlobalId && (
                <PixKeyReplaceSection providerGlobalId={selectedItem.raw.providerGlobalId} />
              )}

              <OrientationProviderSection
                providerGlobalId={selectedItem.raw.providerGlobalId}
                listStatus={selectedItem.raw.orientationStatus}
              />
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
              <DialogTitle>Editar Freelancer</DialogTitle>
              <DialogDescription>
                Vale nos dois módulos (Empresa e Casa). Nome, CPF, telefone e e-mail não se
                mudam aqui — são identidade, com fluxo próprio.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Nome</Label>
                <Input defaultValue={selectedItem.nome} disabled />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5 col-span-2">
                  <Label htmlFor="cidade">Cidade</Label>
                  <NativeSelect
                    id="cidade"
                    value={editForm.city}
                    disabled={!editForm.uf}
                    onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))}
                  >
                    <option value="">
                      {editForm.uf ? "Selecione a cidade" : "Selecione o estado primeiro"}
                    </option>
                    {editCityOptions.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="uf">UF</Label>
                  <NativeSelect
                    id="uf"
                    value={editForm.uf}
                    onChange={(e) => {
                      const uf = e.target.value;
                      setEditForm((f) => ({
                        ...f,
                        uf,
                        // Trocar o estado invalida a cidade escolhida — evita
                        // salvar um par UF/cidade inconsistente.
                        city: (citiesByUf.get(uf) ?? []).includes(f.city) ? f.city : "",
                      }));
                    }}
                  >
                    <option value="">UF</option>
                    {BRAZILIAN_UFS.map(({ uf, name }) => (
                      <option key={uf} value={uf}>
                        {uf} — {name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cargo">Cargo principal (texto livre)</Label>
                <Input
                  id="cargo"
                  value={editForm.jobTitle}
                  onChange={(e) => setEditForm((f) => ({ ...f, jobTitle: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>
                  Cargos que ele aceita{" "}
                  <span className="font-normal text-[#737373]">
                    ({editForm.services.length} selecionado
                    {editForm.services.length === 1 ? "" : "s"})
                  </span>
                </Label>
                {/* Este é o campo que decide o que ele enxerga: com o filtro por
                    função ligado, lista vazia = mural vazio. */}
                {editForm.services.length === 0 && (
                  <p className="rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] leading-tight text-red-800">
                    Sem nenhum cargo, ele não vê vaga nenhuma no aplicativo.
                  </p>
                )}
                <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-[#e5e5e5] p-2">
                  {cargoOptions.length === 0 ? (
                    <p className="text-sm text-[#737373]">Catálogo de cargos indisponível.</p>
                  ) : (
                    cargoOptions.map((opt) => {
                      const on = editForm.services.includes(opt.value);
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => toggleEditService(opt.value)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                            on
                              ? "bg-[#eca826] text-white"
                              : "bg-[#f7f7f7] text-[#737373] hover:bg-[#eca826]/10"
                          }`}
                        >
                          <Briefcase className="h-3.5 w-3.5" />
                          {opt.label}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeModal} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Cancelar</Button>
              <Button
                onClick={handleSaveEdit}
                disabled={updateProvider.isPending}
                className="bg-[#eca826] text-white hover:bg-[#d4951e]"
              >
                {updateProvider.isPending ? "Salvando..." : "Salvar alterações"}
              </Button>
            </DialogFooter>
          </>
        );
      case "ban":
        return (
          <>
            <DialogHeader>
              <DialogTitle>{selectedItem.banned ? "Desbanir Freelancer" : "Banir Freelancer"}</DialogTitle>
              <DialogDescription>
                {selectedItem.banned ? "Reativa o login e a presença nos feeds." : "Bloqueio definitivo de acesso (reversível)."}
              </DialogDescription>
            </DialogHeader>
            {selectedItem.banned ? (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-green-50 border border-green-100">
                <ShieldAlert className="w-5 h-5 text-green-600 mt-0.5 shrink-0" />
                <div className="text-sm text-green-700">
                  <p className="font-medium">Confirmação necessária</p>
                  <p className="mt-1">Desbanir <strong>{selectedItem.nome}</strong>? O login volta a funcionar e o perfil reaparece nos feeds.</p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-red-50 border border-red-100">
                <ShieldAlert className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
                <div className="text-sm text-red-700">
                  <p className="font-medium">Confirmação necessária</p>
                  <p className="mt-1">Banir <strong>{selectedItem.nome}</strong> definitivamente? Ele <strong>não conseguirá mais entrar</strong> na plataforma (login bloqueado) e some dos feeds. A conta e o histórico são mantidos; dá pra reverter depois. Para apagar de vez, use a opção Excluir permanentemente.</p>
                </div>
              </div>
            )}
            <BanReasonFields
              userId={selectedItem.raw.userId ?? null}
              banning={!selectedItem.banned}
              reason={banReason}
              note={banNote}
              error={banError}
              onReason={(v) => {
                setBanReason(v);
                setBanError(null);
              }}
              onNote={setBanNote}
            />
            <DialogFooter>
              <Button variant="outline" onClick={closeModal} disabled={banFreelancer.isPending} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Cancelar</Button>
              {selectedItem.banned ? (
                <Button onClick={handleConfirmBan} disabled={banFreelancer.isPending} className="bg-green-600 text-white hover:bg-green-700">{banFreelancer.isPending ? "Desbanindo…" : "Desbanir"}</Button>
              ) : (
                <Button onClick={handleConfirmBan} disabled={banFreelancer.isPending} className="bg-red-500 text-white hover:bg-red-600">{banFreelancer.isPending ? "Banindo…" : "Banir definitivamente"}</Button>
              )}
            </DialogFooter>
          </>
        );
      case "cargos":
        return (
          <>
            <DialogHeader>
              <DialogTitle>Cargos disponíveis</DialogTitle>
              <DialogDescription>
                Tipos de vaga para os quais {selectedItem.nome} se disponibilizou.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap gap-2 max-h-72 overflow-y-auto py-1">
              {selectedItem.cargos.length === 0 ? (
                <p className="text-sm text-[#737373]">Nenhum cargo selecionado.</p>
              ) : (
                selectedItem.cargos.map((c) => (
                  <span
                    key={c}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#eca826]/10 text-[#b87d12] text-sm font-medium"
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    {cargoLabel(c)}
                  </span>
                ))
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeModal} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Fechar</Button>
            </DialogFooter>
          </>
        );
      case "history":
        return (
          <>
            <DialogHeader>
              <DialogTitle>Histórico do Freelancer</DialogTitle>
              <DialogDescription>Jobs anteriores de {selectedItem.nome}.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {historyLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
                </div>
              ) : historyData.length === 0 ? (
                <p className="text-sm text-[#737373] text-center py-6">Nenhum job encontrado.</p>
              ) : (
                historyData.map((job) => (
                  <div key={job.vacancyId} className="p-3 rounded-lg border border-[#e5e5e5] bg-[#f7f7f7] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-[#1d1d1b]">{job.title}</p>
                      <span className="flex items-center gap-2">
                        {/* F4 (A4): "Ficha" só com RECORDS. */}
                        <FichaLink vacancyId={job.vacancyId} />
                        <span className={`text-xs font-medium ${job.status === "COMPLETED" ? "text-green-600" : "text-red-500"}`}>
                          {job.status === "COMPLETED" ? "Concluído" : "Cancelado"}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#737373]">
                      <span>{formatVacancyDate(job.date)}</span>
                      <span className="font-semibold text-[#1d1d1b]">
                        R$ {(job.payment / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    {job.rating !== null && (
                      <div className="flex items-center gap-2 pt-1 border-t border-[#e5e5e5]">
                        <div className="flex items-center gap-0.5">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star key={i} className={`w-3.5 h-3.5 ${i < job.rating! ? "text-[#eca826] fill-[#eca826]" : "text-[#d4d4d4]"}`} />
                          ))}
                        </div>
                        {job.authorName && (
                          <span className="flex items-center gap-1 text-xs text-[#737373] min-w-0">
                            por
                            <button
                              onClick={() => setSelectedAuthor(historyToAuthor(job))}
                              className="flex items-center gap-1.5 rounded-md px-1 py-0.5 hover:bg-[#eca826]/10 hover:text-[#1d1d1b] cursor-pointer transition-colors min-w-0"
                              title="Ver perfil do avaliador"
                            >
                              <AuthorAvatar name={job.authorName} avatarUrl={job.authorAvatarUrl} className="h-5 w-5 text-[9px]" />
                              <span className="truncate font-medium">{job.authorName}</span>
                            </button>
                          </span>
                        )}
                      </div>
                    )}
                    {job.comment && (
                      <p className="text-xs text-[#525252] italic pl-4 border-l-2 border-[#eca826]/40">&ldquo;{job.comment}&rdquo;</p>
                    )}
                  </div>
                ))
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeModal} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Fechar</Button>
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
            accountType="freelancer"
            onCancel={closeModal}
            onDeleted={closeModal}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Excluir conta</DialogTitle>
              <DialogDescription>Usuário deste freelancer não encontrado.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={closeModal}>Fechar</Button>
            </DialogFooter>
          </>
        );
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
        title="Freelancers"
        description="Freelancers do módulo Bares & Restaurantes (trabalhos/avaliações contam só este módulo)"
        action={
          // A planilha leva os filtros da tela e todas as páginas, não só esta.
          <ExportButton
            download={(signal) => downloadProviders(serverFilters, signal)}
            noun={{ one: "freelancer", many: "freelancers", gender: "m", the: "os freelancers" }}
            total={data ? { value: total, approx: false } : null}
            activeFilters={exportFilterLabels}
            personalData="nome, telefone, e-mail e cidade"
            warning={
              total > EXPORT_MAX_ROWS
                ? `A planilha para em ${EXPORT_MAX_ROWS.toLocaleString("pt-BR")} linhas: saem ${EXPORT_MAX_ROWS.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")}. Use os filtros para baixar menos.`
                : undefined
            }
            recorded={false}
            updating={isPlaceholderData}
          />
        }
      />

      <CompletenessCard />

      {statusCounts.data && (
        <StatusCountsStrip
          counts={statusCounts.data}
          statusFilter={statusFilter}
          orientationFilter={orientationFilter}
          onPickStatus={(status) => {
            setStatusFilter(status);
            setOrientationFilter("");
          }}
          onPickNoOrientation={() => {
            setStatusFilter("active");
            setOrientationFilter("PENDING");
          }}
        />
      )}

      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder="Buscar por nome, email ou telefone..."
        controlledSearch={{ value: search, onChange: setSearch }}
        isFetching={isFetching}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect value={estadoFilter} onChange={setEstadoFilter} options={estadoOptions} placeholder="Estado" />
            <FilterSelect value={cidadeFilter} onChange={setCidadeFilter} options={cidadeOptions} placeholder="Cidade" />
            <FilterSelect value={cargoFilter} onChange={setCargoFilter} options={cargoOptions} placeholder="Cargo" />
            <FilterSelect
              value={statusFilter}
              onChange={setStatusFilter}
              options={statusFilterOptions(newStatusApi)}
              placeholder={newStatusApi ? "Situação" : "Status"}
            />
            <FilterSelect
              value={prioridadeFilter}
              onChange={(v) => setPrioridadeFilter(v as "" | "low" | "normal")}
              options={[
                { value: "low", label: "Baixa" },
                { value: "normal", label: "Normal" },
              ]}
              placeholder="Prioridade"
            />
            <FilterSelect
              value={orientationFilter}
              onChange={setOrientationFilter}
              options={[
                { value: "PENDING", label: "Pendente" },
                { value: "APPROVED", label: "Liberado" },
                { value: "REJECTED", label: "Não liberado" },
              ]}
              placeholder="Orientação"
            />
            {(estadoFilter || cidadeFilter || cargoFilter || statusFilter || prioridadeFilter || orientationFilter) && (
              <button
                onClick={() => {
                  setEstadoFilter("");
                  setCidadeFilter("");
                  setCargoFilter("");
                  setStatusFilter("");
                  setPrioridadeFilter("");
                  setOrientationFilter("");
                }}
                className="h-9 px-3 rounded-lg text-sm text-[#737373] hover:text-[#1d1d1b] hover:bg-[#f7f7f7] cursor-pointer transition-colors"
              >
                Limpar filtros
              </button>
            )}
          </div>
        }
        footer={
          <div className="flex items-center justify-between text-sm text-[#737373]">
            <span>
              {total === 0
                ? "Nenhum freelancer"
                : prioridadeFilter !== ""
                  ? `${rows.length} nesta página após o filtro de prioridade · ${total.toLocaleString("pt-BR")} no total (filtro vale só na página atual)`
                  : `Mostrando ${fromIndex}–${toIndex} de ${total.toLocaleString("pt-BR")}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || isFetching}
                className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[#e5e5e5] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#f7f7f7] cursor-pointer transition-colors"
                title="Página anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-[#1d1d1b]">
                {page} / {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || isFetching}
                className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[#e5e5e5] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#f7f7f7] cursor-pointer transition-colors"
                title="Próxima página"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        }
      />
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        {/* Todo modal desta tela rola por dentro: "Ver perfil" passa da altura
            do celular e sumia com o X e o "Fechar". */}
        <DialogContent className="relative max-h-[88vh] overflow-y-auto">
          <DialogClose onClick={closeModal} />
          {renderModalContent()}
        </DialogContent>
      </Dialog>
      {/* Modal Perfil do Avaliador — renderizado depois do Dialog principal para sobrepor o drawer de histórico */}
      <AuthorProfileDialog
        open={!!selectedAuthor}
        onOpenChange={(open) => !open && setSelectedAuthor(null)}
        author={selectedAuthor}
      />
    </div>
  );
}

/** Linha rótulo → valor do perfil. Alinhada à direita para os valores lerem em
 *  coluna, que é como se compara dois cadastros. */
function CampoPerfil({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#f2f2f2] pb-1.5 last:border-0 last:pb-0">
      <span className="shrink-0 text-[#737373]">{rotulo}</span>
      <span className="text-right text-[#1d1d1b]">{valor}</span>
    </div>
  );
}
