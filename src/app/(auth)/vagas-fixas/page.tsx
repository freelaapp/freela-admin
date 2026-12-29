"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Copy, Loader2, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { DataTable, type Column } from "@/components/shared/data-table";
import { ServerDataTable, type ServerFilter } from "@/components/shared/server-data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { formatCents } from "@/lib/money";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { useAdminFixedJobs, useCreateAdminFixedJob } from "@/modules/admin/application/use-admin-fixed-jobs";
import { useAdminConsultants } from "@/modules/admin/application/use-admin-consultants";
import { ContractorPicker, type PickedContractor } from "@/components/shared/contractor-picker";
import { useContractorContacts } from "@/modules/admin/application/use-contractor-contacts";
import { useAuth } from "@/modules/auth/application/use-auth";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import {
  getFixedJobPostsPage,
  type FixedJobItem,
  type FixedJobWorkScheduleSlot,
} from "@/modules/admin/infrastructure/fixed-jobs-api";
import { useServerTable } from "@/modules/shared/application/use-server-table";
import { formatInstantDate } from "@/lib/date.utils";
import { buildFixedJobLink } from "@/modules/admin/infrastructure/referral-link";

function formatSalary(
  min: number | null,
  max: number | null,
  proposal?: number | null,
): string {
  // Proposta única primeiro: é o campo que web e admin realmente gravam —
  // min/max ficam nulos nesses fluxos e a coluna vivia em "—".
  if (proposal != null) return formatCents(proposal);
  if (min != null && max != null)
    return min === max ? formatCents(min) : `${formatCents(min)} – ${formatCents(max)}`;
  if (min != null) return `A partir de ${formatCents(min)}`;
  if (max != null) return `Até ${formatCents(max)}`;
  return "—";
}

function mapStatus(status: string) {
  return status.toUpperCase() === "OPEN" ? ("open" as const) : ("finished" as const);
}

/**
 * Dias desde a publicação. Serve para o único sintoma que ninguém via: vaga
 * ABERTA acumulando dias com zero candidatos.
 *
 * As 3 vagas do Grupo Trigo passaram 4 dias assim, e a lista não dizia nada — o
 * "0" em Candidatos parecia recém-publicada. É a data que dá o contexto.
 */
function diasEmAberto(createdAt: string): number {
  const ms = Date.now() - new Date(createdAt).getTime();
  return Math.max(Math.floor(ms / 86_400_000), 0);
}

function mapToRow(v: FixedJobItem) {
  return {
    id: v.id,
    empresa: v.companyName,
    cargo: v.role,
    lugar: v.location,
    salario: formatSalary(v.salaryMinInCents, v.salaryMaxInCents, v.salaryProposalInCents),
    candidatos: v.applicationCount,
    // createdAt é INSTANTE UTC — formatVacancyDate (data pura) mostrava o dia
    // seguinte para posts criados após as 21h de Brasília.
    data: formatInstantDate(v.createdAt),
    status: mapStatus(v.status),
    statusKey: v.status.toUpperCase(),
    consultor: v.referringConsultant?.name ?? null,
    diasParada:
      v.status.toUpperCase() === "OPEN" && v.applicationCount === 0
        ? diasEmAberto(v.createdAt)
        : null,
    raw: v,
  };
}

type Row = ReturnType<typeof mapToRow>;

// ---------------------------------------------------------------------------
// Formulário: criar vaga fixa/CLT em nome de um contratante
// ---------------------------------------------------------------------------

type FixedJobFormState = {
  contractorUserId: string;
  title: string;
  role: string;
  category: string;
  companyName: string;
  location: string;
  salaryProposal: string;
  workScheduleSlots: FixedJobWorkScheduleSlot[];
  benefits: string;
  contactEmail: string;
  contactPhone: string;
  applicationInstructions: string;
  description: string;
};

const initialFixedJobForm: FixedJobFormState = {
  contractorUserId: "",
  title: "",
  role: "",
  category: "",
  companyName: "",
  location: "",
  salaryProposal: "",
  workScheduleSlots: [],
  benefits: "",
  contactEmail: "",
  contactPhone: "",
  applicationInstructions: "",
  description: "",
};

const WEEK_DAYS = [
  { id: "monday", label: "Segunda" },
  { id: "tuesday", label: "Terça" },
  { id: "wednesday", label: "Quarta" },
  { id: "thursday", label: "Quinta" },
  { id: "friday", label: "Sexta" },
  { id: "saturday", label: "Sábado" },
  { id: "sunday", label: "Domingo" },
];

const TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const hour = Math.floor(index / 2);
  const minute = index % 2 === 0 ? "00" : "30";
  return `${String(hour).padStart(2, "0")}:${minute}`;
});

const FIXED_JOB_MAX_SALARY_IN_CENTS = 5_000_000;

function toCents(value: string): number | undefined {
  // Aceita pt-BR ("3.500,00" / "3500,00") E ponto decimal ("3500.00").
  // O parser antigo descartava TODO ponto: "350.50" virava 35050 reais (100x).
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  let normalized = trimmed;
  if (trimmed.includes(",")) {
    // vírgula é o decimal; pontos são milhar
    normalized = trimmed.replace(/\./g, "").replace(",", ".");
  } else {
    const dots = trimmed.match(/\./g)?.length ?? 0;
    const afterLastDot = trimmed.split(".").pop() ?? "";
    // um ponto só com 1-2 casas = decimal ("350.5"/"350.50"); resto = milhar
    if (dots > 1 || (dots === 1 && afterLastDot.length === 3)) {
      normalized = trimmed.replace(/\./g, "");
    }
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : undefined;
}

function formatScheduleSlots(slots: FixedJobWorkScheduleSlot[]): string | undefined {
  if (!slots.length) return undefined;
  // Ordena por dia da semana — a ordem de clique nos checkboxes gerava
  // "Sexta • Segunda" no texto que vai pros candidatos.
  const order = new Map(WEEK_DAYS.map((d, i) => [d.label, i]));
  return [...slots]
    .sort((a, b) => (order.get(a.day) ?? 99) - (order.get(b.day) ?? 99))
    .map((slot) => `${slot.day} ${slot.start}-${slot.end}`)
    .join(" • ");
}

function getApiErrorMessage(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const response = (error as { response?: { data?: unknown } }).response;
  const data = response?.data;
  if (typeof data !== "object" || data === null) return null;
  const message =
    (data as { error?: { message?: unknown }; message?: unknown }).error?.message ??
    (data as { message?: unknown }).message;
  return typeof message === "string" ? message : null;
}

function CreateFixedJobDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const createMutation = useCreateAdminFixedJob();
  const [form, setForm] = useState<FixedJobFormState>(initialFixedJobForm);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<PickedContractor | null>(null);
  // O que a tela preencheu sozinha: só isto pode ser trocado. O que a pessoa digitou fica.
  const filled = useRef({ contactEmail: "", contactPhone: "" });
  const filledFor = useRef<string | null>(null);
  const contacts = useContractorContacts([chosen?.id]);
  const contact = contacts.contactOf(chosen?.id);
  // A API só manda o e-mail para a área Empresas: sem ela, o vazio não quer dizer "sem e-mail".
  const { hasPermission } = useAuth();
  const emailMissing = !!contact && !contact.contactEmail && !contact.registrationEmail && !form.contactEmail;

  useEffect(() => {
    if (!contact || filledFor.current === contact.id) return;
    filledFor.current = contact.id;
    const found = {
      contactEmail: contact.contactEmail ?? contact.registrationEmail ?? "",
      contactPhone: contact.contactPhone ?? "",
    };
    setForm((current) => {
      const next = { ...current };
      for (const field of ["contactEmail", "contactPhone"] as const) {
        if (current[field] || !found[field]) continue;
        next[field] = found[field];
        filled.current[field] = found[field];
      }
      return next;
    });
  }, [contact]);

  const contactPlaceholder = (fallback: string) => (contacts.isLoading ? "Buscando contato…" : fallback);

  function updateField(field: keyof FixedJobFormState, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function handleContractorChange(userId: string | null, option: PickedContractor | null) {
    // A mesma empresa de novo: limpar e esperar o contato deixaria os campos vazios para sempre.
    if (option && option.id === chosen?.id) return;
    setChosen(option);
    filledFor.current = null;
    const previous = { ...filled.current };
    filled.current = { contactEmail: "", contactPhone: "" };
    setForm((current) => ({
      ...current,
      contractorUserId: userId ?? "",
      // "Empresa sem nome" é texto da lista: não vai para a vaga, que é pública.
      companyName: option ? option.name.trim() : current.companyName,
      location: option ? [option.city, option.uf].filter(Boolean).join("/") : current.location,
      contactEmail: current.contactEmail === previous.contactEmail ? "" : current.contactEmail,
      contactPhone: current.contactPhone === previous.contactPhone ? "" : current.contactPhone,
    }));
  }

  function toggleScheduleDay(day: string) {
    setForm((current) => {
      const exists = current.workScheduleSlots.some((slot) => slot.day === day);
      return {
        ...current,
        workScheduleSlots: exists
          ? current.workScheduleSlots.filter((slot) => slot.day !== day)
          : [...current.workScheduleSlots, { day, start: "08:00", end: "18:00" }],
      };
    });
  }

  function updateScheduleSlot(day: string, field: "start" | "end", value: string) {
    setForm((current) => ({
      ...current,
      workScheduleSlots: current.workScheduleSlots.map((slot) =>
        slot.day === day ? { ...slot, [field]: value } : slot,
      ),
    }));
  }

  function close() {
    setForm(initialFixedJobForm);
    setChosen(null);
    filled.current = { contactEmail: "", contactPhone: "" };
    filledFor.current = null;
    setError(null);
    onOpenChange(false);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!form.contractorUserId) return setError("Selecione a empresa.");
    if (!form.title.trim()) return setError("Informe o título da vaga.");
    if (!form.role.trim()) return setError("Informe o cargo.");
    if (!form.companyName.trim()) return setError("Informe a empresa.");
    if (!form.location.trim()) return setError("Informe a localidade.");
    if (!form.description.trim()) return setError("Informe a descrição da vaga.");

    const salaryProposalInCents = toCents(form.salaryProposal);
    if (form.salaryProposal.trim() && salaryProposalInCents === undefined) {
      return setError("Informe uma proposta salarial válida.");
    }
    if (salaryProposalInCents !== undefined && salaryProposalInCents > FIXED_JOB_MAX_SALARY_IN_CENTS) {
      return setError("A proposta salarial deve ser de até R$ 50.000,00.");
    }

    createMutation.mutate(
      {
        contractorUserId: form.contractorUserId,
        title: form.title.trim(),
        role: form.role.trim(),
        category: form.category.trim() || undefined,
        companyName: form.companyName.trim(),
        description: form.description.trim(),
        location: form.location.trim(),
        salaryProposalInCents,
        workSchedule: formatScheduleSlots(form.workScheduleSlots),
        workScheduleSlots: form.workScheduleSlots.length ? form.workScheduleSlots : undefined,
        benefits: form.benefits.trim() || undefined,
        contactEmail: form.contactEmail.trim() || undefined,
        contactPhone: form.contactPhone.trim() || undefined,
        applicationInstructions: form.applicationInstructions.trim() || undefined,
      },
      {
        onSuccess: () => close(),
        onError: (err) =>
          setError(getApiErrorMessage(err) ?? "Não foi possível criar a vaga fixa."),
      },
    );
  }

  const textareaClass =
    "w-full resize-none rounded-md border border-[#e5e5e5] bg-white px-3 py-2 text-sm text-[#1d1d1b] placeholder:text-[#a3a3a3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eca826]";

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="max-h-[88vh] overflow-y-auto">
        <DialogClose onClick={close} />
        <DialogHeader>
          <DialogTitle>Criar vaga fixa / CLT</DialogTitle>
          <DialogDescription>
            Publica uma vaga fixa no mural em nome de uma empresa. Ela nasce aberta, igual à
            que a própria empresa criaria.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="grid gap-3">
          <ContractorPicker
            id="fj-contractor"
            label="Empresa *"
            valueKey="userId"
            value={form.contractorUserId || null}
            onChange={handleContractorChange}
          />

          <div className="grid gap-1.5">
            <Label htmlFor="fj-title">Título da vaga *</Label>
            <Input
              id="fj-title"
              value={form.title}
              onChange={(e) => updateField("title", e.target.value)}
              placeholder="Ex: Garçom efetivo"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="fj-role">Cargo *</Label>
              <Input
                id="fj-role"
                value={form.role}
                onChange={(e) => updateField("role", e.target.value)}
                placeholder="Ex: Garçom"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="fj-category">Categoria</Label>
              <Input
                id="fj-category"
                value={form.category}
                onChange={(e) => updateField("category", e.target.value)}
                placeholder="Ex: Bares & Restaurantes"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="fj-company">Nome da empresa na vaga *</Label>
              <Input
                id="fj-company"
                value={form.companyName}
                onChange={(e) => updateField("companyName", e.target.value)}
                placeholder="Nome da empresa"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="fj-location">Localidade *</Label>
              <Input
                id="fj-location"
                value={form.location}
                onChange={(e) => updateField("location", e.target.value)}
                placeholder="Cidade/UF"
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="fj-salary">Proposta salarial (R$)</Label>
            <Input
              id="fj-salary"
              inputMode="decimal"
              value={form.salaryProposal}
              onChange={(e) => updateField("salaryProposal", e.target.value)}
              placeholder="Ex: 3200"
            />
          </div>

          <div className="rounded-md border border-[#e5e5e5] p-3">
            <p className="mb-2 text-sm font-medium text-[#1d1d1b]">Jornada</p>
            <div className="grid gap-2">
              {WEEK_DAYS.map((day) => {
                const slot = form.workScheduleSlots.find((item) => item.day === day.label);
                return (
                  <div
                    key={day.id}
                    className="grid grid-cols-[96px_1fr] items-center gap-2 rounded-md bg-[#f7f7f7] px-2 py-2 text-sm"
                  >
                    <label className="flex items-center gap-2 font-medium text-[#1d1d1b]">
                      <input
                        type="checkbox"
                        checked={Boolean(slot)}
                        onChange={() => toggleScheduleDay(day.label)}
                        className="size-4 accent-[#eca826]"
                      />
                      {day.label}
                    </label>
                    {slot ? (
                      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                        <NativeSelect
                          value={slot.start}
                          onChange={(e) => updateScheduleSlot(day.label, "start", e.target.value)}
                          className="py-1.5"
                        >
                          {TIME_OPTIONS.map((time) => (
                            <option key={time} value={time}>
                              {time}
                            </option>
                          ))}
                        </NativeSelect>
                        <span className="text-xs text-[#a3a3a3]">às</span>
                        <NativeSelect
                          value={slot.end}
                          onChange={(e) => updateScheduleSlot(day.label, "end", e.target.value)}
                          className="py-1.5"
                        >
                          {TIME_OPTIONS.map((time) => (
                            <option key={time} value={time}>
                              {time}
                            </option>
                          ))}
                        </NativeSelect>
                      </div>
                    ) : (
                      <span className="text-xs text-[#a3a3a3]">Sem expediente</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="fj-benefits">Benefícios</Label>
            <textarea
              id="fj-benefits"
              rows={2}
              value={form.benefits}
              onChange={(e) => updateField("benefits", e.target.value)}
              className={textareaClass}
              placeholder="Ex: Vale-transporte, vale-refeição"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="fj-contact-email">E-mail de contato</Label>
              <Input
                id="fj-contact-email"
                type="email"
                value={form.contactEmail}
                onChange={(e) => updateField("contactEmail", e.target.value)}
                placeholder={contactPlaceholder("contato@empresa.com")}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="fj-contact-phone">Telefone de contato</Label>
              <Input
                id="fj-contact-phone"
                value={form.contactPhone}
                onChange={(e) => updateField("contactPhone", e.target.value)}
                placeholder={contactPlaceholder("(11) 90000-0000")}
              />
            </div>
          </div>

          {chosen && contacts.isError && (
            <p role="status" className="text-sm text-[#8a5300]">
              Não conseguimos trazer o contato. Preencha à mão.
            </p>
          )}

          {emailMissing && (
            <p role="status" className="text-sm text-[#8a5300]">
              {hasPermission("COMPANIES")
                ? "Esta empresa não tem e-mail cadastrado. Preencha à mão."
                : "E-mail não liberado para a sua área. Preencha à mão."}
            </p>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="fj-instructions">Instruções para o candidato</Label>
            <textarea
              id="fj-instructions"
              rows={2}
              value={form.applicationInstructions}
              onChange={(e) => updateField("applicationInstructions", e.target.value)}
              className={textareaClass}
              placeholder="Como o candidato deve se candidatar"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="fj-description">Descrição da vaga *</Label>
            <textarea
              id="fj-description"
              rows={5}
              value={form.description}
              onChange={(e) => updateField("description", e.target.value)}
              className={textareaClass}
              placeholder="Descreva a vaga, requisitos e responsabilidades"
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={createMutation.isPending || contacts.isLoading}>
              {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Criar vaga fixa
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Link público da vaga, para o admin divulgar à mão — em grupo, DM ou anúncio.
 * É a mesma rota que o aviso automático usa: a VAGA, não o mural (o mural
 * filtra por proximidade e pode não mostrar a vaga a quem abriu o link).
 */
async function copiarLinkDaVaga(id: string) {
  const link = buildFixedJobLink(id, {
    webAppUrl: process.env.NEXT_PUBLIC_WEB_APP_URL,
    apiUrl: process.env.NEXT_PUBLIC_API_URL,
  });
  try {
    await navigator.clipboard.writeText(link);
    toast.success("Link da vaga copiado!");
  } catch {
    // Clipboard bloqueado (contexto inseguro, permissão negada): mostra o link
    // para copiar na mão em vez de deixar o admin sem saída.
    toast.error(`Não foi possível copiar. Link: ${link}`);
  }
}

/** Na lista em páginas quem ordena é o servidor: ordenar só o que está aberto enganaria. */
function buildColumns(isSuperAdmin: boolean): Column<Row>[] {
  return [
    { header: "Empresa", accessor: "empresa" as const, sortable: true, sortAccessor: (r: Row) => r.empresa },
    { header: "Cargo", accessor: "cargo" as const, sortable: true, sortAccessor: (r: Row) => r.cargo },
    { header: "Lugar", accessor: "lugar" as const, className: "hidden md:table-cell" },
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
    { header: "Salário", accessor: "salario" as const, className: "hidden lg:table-cell" },
    {
      header: "Candidatos",
      accessor: (row: Row) => (
        <Link
          href={`/vagas-fixas/${row.id}`}
          className="inline-flex items-center gap-1.5 font-medium text-[#eca826] transition-colors hover:underline"
          title="Ver candidatos"
        >
          <Users className="w-4 h-4" />
          {row.candidatos}
        </Link>
      ),
      sortable: true,
      sortAccessor: (r: Row) => r.candidatos,
    },
    {
      header: "Parada há",
      accessor: (row: Row) =>
        row.diasParada === null ? (
          <span className="text-[#a3a3a3]">—</span>
        ) : (
          <span
            className={
              row.diasParada >= 3 ? "font-semibold text-red-600" : "text-[#737373]"
            }
            title="Vaga aberta sem nenhum candidato"
          >
            {row.diasParada === 0 ? "hoje" : `${row.diasParada}d`}
          </span>
        ),
      className: "hidden md:table-cell",
      sortable: true,
      sortAccessor: (r: Row) => r.diasParada ?? -1,
    },
    { header: "Criada em", accessor: "data" as const, sortable: true, sortAccessor: (r: Row) => new Date(r.raw.createdAt) },
    { header: "Situação", accessor: (row: Row) => <StatusBadge status={row.status} /> },
    {
      header: "Divulgar",
      accessor: (row: Row) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => copiarLinkDaVaga(row.id)}
          title="Copiar link da vaga para divulgar"
          className="text-[#737373] hover:text-[#1d1d1b]"
        >
          <Copy className="w-4 h-4" />
        </Button>
      ),
    },
  ];
}

const STATUS_FILTER: ServerFilter = {
  kind: "chips",
  key: "status",
  label: "Situação",
  allLabel: "Todas",
  options: [
    { value: "OPEN", label: "Abertas" },
    { value: "CLOSED", label: "Encerradas" },
  ],
};

/** A lista em páginas não sabe filtrar "sem candidato": esta visão lê todas as vagas. */
function WithoutCandidates({ columns, consultantId }: { columns: Column<Row>[]; consultantId?: string }) {
  const { data: posts, isLoading, isError, refetch } = useAdminFixedJobs(consultantId);
  if (isLoading) return <p className="py-10 text-center text-sm text-[#737373]">Lendo todas as vagas…</p>;
  if (isError) {
    return (
      <div className="py-10 text-center">
        <p className="mb-3 text-sm text-red-600">Erro ao carregar vagas fixas.</p>
        <Button variant="outline" onClick={() => refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  // A mais parada primeiro: é aqui que mora vaga invisível.
  const rows = (posts ?? [])
    .map(mapToRow)
    .filter((row) => row.diasParada !== null)
    .sort((a, b) => (b.diasParada ?? 0) - (a.diasParada ?? 0));
  return (
    <DataTable
      columns={columns}
      data={rows}
      searchPlaceholder="Buscar por empresa..."
      searchKey="empresa"
      emptyMessage="Nenhuma vaga aberta sem candidato."
      footer={
        <span className="text-xs text-[#737373]">
          {rows.length} vaga(s) aberta(s) sem nenhum candidato, contando todas as vagas
        </span>
      }
    />
  );
}

/** Precisa de `<Suspense>` em volta (os filtros ficam no endereço). */
function VagasFixasScreen() {
  // Criar vaga on-behalf segue super-admin; o filtro por consultor também.
  const { isSuperAdmin } = useAuth();
  const { data: consultants } = useAdminConsultants();
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const table = useServerTable<FixedJobItem, { status?: string; consultantId?: string }>({
    key: ["admin", "fixed-jobs", "posts-page"],
    fetchPage: (params) => getFixedJobPostsPage(params),
    rowId: (post) => post.id,
    filterKeys: ["status", "consultantId"],
    filterValues: { status: ["OPEN", "CLOSED"] },
    search: true,
  });

  const filters: ServerFilter[] = [
    STATUS_FILTER,
    ...(isSuperAdmin
      ? [
          {
            kind: "select" as const,
            key: "consultantId",
            label: "Consultor",
            allLabel: "Todos os consultores",
            options: (consultants ?? []).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` })),
          },
        ]
      : []),
  ];

  const columns = buildColumns(isSuperAdmin);
  // A tabela em páginas recebe a vaga como veio da API; a célula é a mesma das linhas prontas.
  const pagedColumns: Column<FixedJobItem>[] = columns.map((column) => ({
    header: column.header,
    className: column.className,
    accessor: (post) => {
      const row = mapToRow(post);
      return typeof column.accessor === "function" ? column.accessor(row) : String(row[column.accessor] ?? "");
    },
  }));

  return (
    <div>
      <PageHeader
        title="Vagas Fixas / CLT"
        description="Vagas fixas (CLT/efetivas) publicadas no mural pelas empresas"
        action={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Criar vaga fixa
          </Button>
        }
      />
      <label className="mb-3 flex min-h-11 items-center gap-2 text-sm text-[#1d1d1b]">
        <input
          type="checkbox"
          className="h-4 w-4 accent-[#1d1d1b]"
          checked={onlyEmpty}
          onChange={(e) => setOnlyEmpty(e.target.checked)}
        />
        Só vagas abertas sem candidato
      </label>
      {onlyEmpty ? (
        <WithoutCandidates columns={columns} consultantId={table.filters.consultantId || undefined} />
      ) : (
        <ServerDataTable
          table={table}
          columns={pagedColumns}
          noun={{ one: "vaga", many: "vagas", gender: "f", the: "as vagas" }}
          caption="Vagas fixas, das mais novas para as mais antigas"
          search={{ placeholder: "Título, cargo ou empresa" }}
          filters={filters}
          empty={{ title: "Nenhuma vaga fixa ainda." }}
        />
      )}
      <CreateFixedJobDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}

export default function VagasFixasPage() {
  const { isChecking, allowed } = useAreaGuard("FIXED_JOBS");
  const spinner = (
    <div className="flex items-center justify-center h-[60vh]">
      <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
    </div>
  );
  if (isChecking || !allowed) return spinner;
  return (
    <Suspense fallback={spinner}>
      <VagasFixasScreen />
    </Suspense>
  );
}
