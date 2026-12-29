import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";
import { opsCom, presencaCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";

// Lote da reunião de 30/11 (telas.md a.1–a.5): o detalhe da vaga vira "modo operacional" quando a
// lista traz o bloco `ops` (chave ADMIN_VACANCY_OPS_ENABLED na API) e a vaga tem titular aceito ou
// serviço. Sem o bloco, o modal é o de hoje e a rota /operations NÃO é chamada.

const state = vi.hoisted(() => ({ vacancies: undefined as VacancyItem[] | undefined }));
const { mutation } = vi.hoisted(() => ({
  mutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const auth = vi.hoisted(() => ({ finance: false }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { name: "Suporte" },
    isSuperAdmin: false,
    hasPermission: (p: string) => (p === "FINANCE" ? auth.finance : true),
  }),
}));
const ops = vi.hoisted(() => ({
  calls: [] as Array<{ id: string | null; enabled: boolean }>,
  data: null as unknown,
}));
vi.mock("@/modules/admin/application/use-vacancy-operations", () => ({
  useVacancyOperations: (id: string | null, enabled: boolean) => {
    ops.calls.push({ id, enabled });
    return { data: enabled ? ops.data : undefined, isError: false, refetch: vi.fn() };
  },
}));
vi.mock("@/modules/admin/infrastructure/support-checklist-api", () => ({
  getSupportChecklist: vi.fn(async () => []),
  tickSupportAction: vi.fn(),
  untickSupportAction: vi.fn(),
  tickSupportActions: vi.fn(),
  sendSupportAction: vi.fn(),
}));
vi.mock("../_components/vacancy-payout-block", () => ({
  VacancyPayoutBlock: () => <div data-testid="bloco-pagamento" />,
}));
const titular = vi.hoisted(() => ({
  list: [] as unknown[],
}));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/application/use-admin-vacancies", () => ({
  useAdminVacancies: () => ({ data: state.vacancies, isLoading: false, isError: false, isFetching: false }),
}));
vi.mock("@/modules/admin/application/use-contractor-contacts", () => ({
  useContractorContacts: () => ({ contactOf: () => undefined }),
}));
vi.mock("@/modules/admin/application/use-admin-consultants", () => ({ useAdminConsultants: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-issue-reports", () => ({ useOpenIssueReports: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-vacancy-candidacies", () => ({
  useConfirmCandidacy: mutation,
  useReinstateCandidacy: mutation,
  useAcceptCandidacy: mutation,
  useRestoreCandidacy: mutation,
  useConfirmPrestartByPhone: mutation,
  useVacancyCandidacies: () => ({ data: titular.list, isLoading: false }),
}));
// O modo "Escolher titular e suplentes" lê os suplentes da vaga aberta no modal; aqui não vai à rede.
// Reunião de 30/11: a lista de candidatos também recebe os suplentes (alocados no topo).
const reservas = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/modules/admin/application/use-vacancy-reserves", () => ({
  useVacancyReserves: () => ({ data: reservas.data }),
  // 03/12: o "Desvincular suplente" do bloco tira pela troca da lista.
  useReplaceReserves: mutation,
}));
vi.mock("@/modules/admin/application/use-admin-catalog", () => ({ useCatalogRoles: () => ({ data: [] }) }));
vi.mock("@/modules/admin/application/use-vacancy-feedbacks", () => ({
  useVacancyFeedbacks: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-admin-cancel-vacancy", () => ({
  useAdminCancelVacancy: mutation,
  useFinalizeVacancy: mutation,
  getAxiosErrorMessage: () => "erro",
}));
// O "Desvincular freelancer" tem mutation própria para os testes controlarem a resposta da API.
const remocao = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
vi.mock("@/modules/admin/application/use-admin-remove-candidacy", () => ({ useAdminRemoveCandidacy: () => remocao }));
vi.mock("@/modules/admin/application/use-vacancy-outreach", () => ({
  useVacancyOutreach: () => ({ enviados: new Map(), registros: new Map() }),
  useSendVacancyStageMessage: mutation,
  useResendVacancyGroupMessage: mutation,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

// As três seções por vaga viram marcadores: o que se conta é quantas vezes cada uma aparece.
vi.mock("../_components/vacancy-group-broadcasts-section", () => ({
  VacancyGroupBroadcastsSection: () => <section data-testid="secao-divulgacao" />,
}));
vi.mock("@/components/admin/vacancy/compatible-invite-section", () => ({
  CompatibleInviteSection: () => <section data-testid="secao-convite" />,
}));
vi.mock("@/components/admin/vacancy/vacancy-reserves-section", () => ({
  VacancyReservesSection: () => <section data-testid="secao-reservas" />,
}));
// Fluxo v2, fatia E: a rodada de seleção é a 4ª seção por vaga (chave `selecao-`).
vi.mock("@/components/admin/vacancy/vacancy-selection-round-section", () => ({
  VacancySelectionRoundSection: () => <section data-testid="secao-selecao" />,
}));

// O resto do modal, com dados próprios, fica fora deste teste.
const listaProps = vi.hoisted(() => ({ last: undefined as Record<string, unknown> | undefined }));
vi.mock("@/components/admin/vacancy/vacancy-candidacy-list", () => ({
  VacancyCandidacyList: (props: Record<string, unknown>) => {
    listaProps.last = props;
    return <section data-testid="lista-candidatos" />;
  },
}));
vi.mock("@/components/admin/vacancy/vacancy-feedbacks-section", () => ({ VacancyFeedbacksSection: () => null }));
vi.mock("@/components/admin/vacancy/vacancy-price-history-section", () => ({ VacancyPriceHistorySection: () => null }));
vi.mock("@/components/admin/vacancy/issue-report-queue", () => ({ IssueReportQueue: () => null }));
const relato = vi.hoisted(() => ({ last: undefined as { faltaConfirmada?: boolean } | undefined }));
vi.mock("@/components/admin/vacancy/issue-report-resolution", () => ({
  IssueReportResolution: (props: { faltaConfirmada?: boolean }) => {
    relato.last = props;
    return null;
  },
}));
vi.mock("../_components/vacancy-board", () => ({ VacancyBoard: () => null }));
vi.mock("../_components/support-auto-settings-dialog", () => ({ SupportAutoSettingsDialog: () => null }));
vi.mock("../_components/vacancy-dispatch-cell", () => ({ VacancyDispatchCell: () => null }));
vi.mock("../_components/vacancy-documents-cell", () => ({ VacancyDocumentsCell: () => null }));
vi.mock("../_components/group-dispatch-badge", () => ({ GroupDispatchBadge: () => null }));
const roteiro = vi.hoisted(() => ({ last: undefined as VacancyItem | undefined }));
vi.mock("../_components/vacancy-roadmap", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  VacancyRoadmap: ({ vacancy }: { vacancy: VacancyItem }) => {
    roteiro.last = vacancy;
    return null;
  },
}));

// Vagas em lote, fatia 1 (A1): por padrão a API é a de antes (404); cada teste pode trocar.
const lotsApi = vi.hoisted(() => ({ byVacancy: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/lots-api", () => ({ getAdminLotByVacancy: lotsApi.byVacancy }));
function rejectWith404() {
  const err = Object.assign(new Error("Not Found"), { isAxiosError: true, response: { status: 404, data: {} } });
  lotsApi.byVacancy.mockRejectedValue(err);
}

import { toast } from "sonner";
import JobsPage from "../page";
import { abrirTabela } from "./abrir-tabela";

const EM_UMA_SEMANA = new Date(Date.now() + 7 * 24 * 3600_000).toISOString();

// Vaga aberta, sem freelancer, com o turno por começar: o convite aparece.
const vagaAberta = (over: Partial<VacancyItem> = {}): VacancyItem => ({
  id: "vac-1",
  contractorId: "c1",
  title: "Garçom",
  description: null,
  serviceType: "Garçom",
  date: EM_UMA_SEMANA,
  startTime: EM_UMA_SEMANA,
  endTime: EM_UMA_SEMANA,
  payment: 15000,
  address: "Juiz de Fora",
  cityId: null,
  status: "OPEN",
  createdAt: "2026-10-10T12:00:00.000Z",
  contractorCompanyName: "Bar do Zé",
  providerId: null,
  providerName: null,
  providerPixKeys: [],
  candidacyCount: 2,
  ...over,
} as VacancyItem);

// A empresa escolheu a Ana: a vaga fecha e o bloco do freelancer aparece no topo do modal.
const vagaFechada = () =>
  vagaAberta({
    status: "CLOSED",
    providerId: "p-ana",
    providerName: "Ana Souza",
    providerPixKeys: [{ keyType: "CPF", keyValue: "111.111.111-11", isDefault: true }],
  });

let client: QueryClient;
function ui() {
  return (
    <QueryClientProvider client={client}>
      <JobsPage />
    </QueryClientProvider>
  );
}

const ANA = {
  id: "cand-ana",
  providerId: "p-ana",
  providerName: "Ana Souza",
  providerPhone: "11987654321",
  providerEmail: null,
  status: "ACCEPTED",
  createdAt: "2026-10-10T12:00:00.000Z",
  confirmedAt: null,
};

beforeEach(() => {
  client = new QueryClient();
  reservas.data = { chosen: [] };
  auth.finance = false;
  ops.calls = [];
  ops.data = null;
  remocao.mutateAsync.mockReset();
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
  titular.list = [ANA];
  state.vacancies = [vagaFechada()];
  lotsApi.byVacancy.mockReset();
  rejectWith404();
});

function abrirModal() {
  render(ui());
  abrirTabela();
  fireEvent.click(screen.getAllByTitle("Ver")[0]);
  return screen.getByTestId("modal-vaga-corpo");
}

/** O painel do diálogo "Desvincular freelancer" (título → cabeçalho → painel). */
function dialogoDesvincular(): HTMLElement {
  const titulo = screen.getByRole("heading", { name: "Desvincular freelancer" });
  return titulo.parentElement!.parentElement!;
}

describe("detalhe da vaga: modo operacional", () => {
  it("chave desligada (sem ops): modal de hoje e nenhum pedido a /operations", () => {
    abrirModal();
    expect(screen.queryByTestId("bloco-agora")).toBeNull();
    expect(screen.queryByTestId("quem-vai-trabalhar")).toBeNull();
    expect(ops.calls.every((c) => c.enabled === false)).toBe(true);
    expect(listaProps.last?.allocation).toEqual({ reserves: [] });
    // O "Freelancer alocado" continua no resumo, como hoje.
    expect(screen.getByTestId("resumo-vaga")).toHaveTextContent("Freelancer alocado");
  });

  it("vaga antiga (ops nulo): também o modal de hoje", () => {
    state.vacancies = [{ ...vagaFechada(), ops: null }];
    abrirModal();
    expect(screen.queryByTestId("bloco-agora")).toBeNull();
    expect(ops.calls.every((c) => c.enabled === false)).toBe(true);
  });

  it("vaga cancelada com ops: modal de hoje", () => {
    state.vacancies = [{ ...vagaFechada(), status: "CANCELLED", ops: opsCom() }];
    abrirModal();
    expect(screen.queryByTestId("quem-vai-trabalhar")).toBeNull();
  });

  it("com ops e titular: Agora, Quem vai trabalhar e só os outros candidatos embaixo", () => {
    state.vacancies = [
      {
        ...vagaFechada(),
        job: { id: "job-1", status: "SCHEDULED" },
        ops: opsCom({ presence: presencaCom("SCHEDULED", "Aguardando início") }),
      },
    ];
    abrirModal();
    expect(ops.calls.some((c) => c.id === "vac-1" && c.enabled)).toBe(true);
    expect(screen.getByTestId("bloco-agora")).toHaveTextContent("Começa em");
    expect(screen.getByTestId("bloco-agora")).toHaveTextContent("Ana ainda não confirmou.");
    const quem = screen.getByTestId("quem-vai-trabalhar");
    expect(quem).toHaveTextContent("Ana Souza");
    expect(quem).toHaveTextContent("Ainda não confirmou");
    expect(screen.getByRole("button", { name: /Confirmar presença por ele/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ligar para Ana Souza" })).toHaveAttribute("href", "tel:11987654321");
    expect(listaProps.last?.allocation).toEqual({ reserves: [], hideAllocated: true });
    // Os outros candidatos vêm depois de "Quem vai trabalhar" e antes do bloco fechado.
    const lista = screen.getByTestId("lista-candidatos");
    expect(quem.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lista.compareDocumentPosition(screen.getByTestId("detalhes-vaga")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // O titular sai do resumo (subiu para o cartão).
    expect(screen.getByTestId("resumo-vaga")).not.toHaveTextContent("Freelancer alocado");
  });

  // 02/12: o "Desvincular" escondido no "⋯" fez o suporte cancelar a vaga inteira.
  it("'Desvincular da vaga' à vista no titular abre o diálogo de desvincular (não o de cancelar a vaga)", () => {
    state.vacancies = [
      {
        ...vagaFechada(),
        job: { id: "job-1", status: "SCHEDULED" },
        ops: opsCom({ presence: presencaCom("SCHEDULED", "Aguardando início") }),
      },
    ];
    abrirModal();
    const cartao = screen.getByTestId("cartao-titular");
    fireEvent.click(within(cartao).getByRole("button", { name: "Desvincular da vaga: Ana Souza" }));
    expect(within(dialogoDesvincular()).getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cancelar Vaga" })).toBeNull();
  });

  // Revisão de 02/12: concluído sem ninguém tocar em "Iniciar", o início fica nulo; a página passa
  // o status do serviço da lista para o botão não prometer o que a API recusa (422).
  it("serviço concluído sem início gravado: 'Desvincular da vaga' apagado, 'já terminou'", () => {
    state.vacancies = [
      {
        ...vagaFechada(),
        job: { id: "job-1", status: "COMPLETED" },
        ops: opsCom({ presence: presencaCom("ATTENDED", "Compareceu") }),
      } as VacancyItem,
    ];
    abrirModal();
    const desvincular = within(screen.getByTestId("cartao-titular")).getByRole("button", {
      name: "Desvincular da vaga: Ana Souza",
    });
    expect(desvincular).toBeDisabled();
    expect(desvincular).toHaveAccessibleDescription("O serviço já terminou. Não dá para desvincular.");
  });

  // A falta confirmada deixa a vaga CLOSED e o serviço COMPLETED: "Finalizar e pagar" gravava um
  // repasse que falhou, de valor zero, e não há vaga a cancelar.
  describe("falta confirmada: sem 'Finalizar e pagar' nem 'Cancelar Vaga'", () => {
    // O estorno pode ter falhado (o robô desiste e avisa a equipe): a frase não pode negar o problema.
    const FRASE =
      "Falta confirmada: a vaga está encerrada. Se o dinheiro da empresa não voltou, veja o Financeiro.";
    const comServico = (over: Partial<VacancyItem> = {}): VacancyItem => ({
      ...vagaFechada(),
      job: { id: "job-1", status: "COMPLETED" },
      ...over,
    });

    it("some com os dois botões, diz por quê e avisa o relato de problema", () => {
      state.vacancies = [
        comServico({ ops: opsCom({ presence: presencaCom("NO_SHOW_CONFIRMED", "Falta confirmada") }) }),
      ];
      abrirModal();
      expect(screen.queryByRole("button", { name: "Finalizar e pagar" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Cancelar Vaga" })).toBeNull();
      expect(screen.getByText(FRASE)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Fechar" })).toBeInTheDocument();
      expect(relato.last?.faltaConfirmada).toBe(true);
    });

    it("vale o detalhe relido (60 s) quando a lista ainda é a de antes da decisão", () => {
      state.vacancies = [
        comServico({ ops: opsCom({ presence: presencaCom("IN_SUPPORT_REVIEW", "Em verificação pelo suporte") }) }),
      ];
      ops.data = {
        ...opsCom({ presence: presencaCom("NO_SHOW_CONFIRMED", "Falta confirmada") }),
        vacancyId: "vac-1",
        jobId: "job-1",
        principal: null,
        contractor: { name: null, contactPhone: null },
        start: null,
        reserves: [],
      };
      abrirModal();
      expect(screen.queryByRole("button", { name: "Finalizar e pagar" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Cancelar Vaga" })).toBeNull();
      expect(screen.getByText(FRASE)).toBeInTheDocument();
      // O Histórico lê a mesma presença: não pode dizer "Serviço concluído" com "Falta confirmada" em cima.
      fireEvent.click(screen.getByRole("tab", { name: /Histórico/ }));
      expect(roteiro.last?.ops?.presence?.stage).toBe("NO_SHOW_CONFIRMED");
    });

    it.each([
      ["sem o bloco", undefined],
      ["bloco nulo", null],
      ["presença nula", opsCom()],
      ["compareceu", opsCom({ presence: presencaCom("ATTENDED", "Compareceu") })],
      ["não chegou, ainda sem decisão", opsCom({ presence: presencaCom("NOT_ARRIVED_REPORTED", "Não chegou") })],
    ])("%s: os dois botões continuam, sem a frase", (_nome, bloco) => {
      state.vacancies = [comServico(bloco === undefined ? {} : { ops: bloco })];
      abrirModal();
      expect(screen.getByRole("button", { name: "Finalizar e pagar" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Cancelar Vaga" })).toBeInTheDocument();
      expect(screen.queryByText(FRASE)).toBeNull();
      expect(relato.last?.faltaConfirmada).not.toBe(true);
    });

    it("vaga cancelada: segue sem os botões e sem a frase", () => {
      state.vacancies = [comServico({ status: "CANCELLED", ops: opsCom() })];
      abrirModal();
      expect(screen.queryByRole("button", { name: "Finalizar e pagar" })).toBeNull();
      expect(screen.queryByText(FRASE)).toBeNull();
    });
  });

  describe("'Cancelar Vaga': o aviso só aponta o 'Desvincular' quando ele vale", () => {
    const abrirCancelar = () => {
      abrirModal();
      fireEvent.click(screen.getByRole("button", { name: "Cancelar Vaga" }));
      return screen.getByTestId("cancelar-vaga-inteira-aviso");
    };

    it("titular aceito e serviço agendado: aponta o 'Desvincular da vaga'", () => {
      state.vacancies = [{ ...vagaFechada(), job: { id: "job-1", status: "SCHEDULED" }, ops: opsCom() } as VacancyItem];
      expect(abrirCancelar()).toHaveTextContent(
        'Isto cancela a VAGA INTEIRA. Para tirar só o freelancer, volte e use "Desvincular da vaga" no cartão dele.',
      );
    });

    it("serviço concluído: só o aviso da vaga inteira (o 'Desvincular' está apagado)", () => {
      state.vacancies = [{ ...vagaFechada(), job: { id: "job-1", status: "COMPLETED" }, ops: opsCom() } as VacancyItem];
      const aviso = abrirCancelar();
      expect(aviso).toHaveTextContent("Isto cancela a VAGA INTEIRA.");
      expect(aviso).not.toHaveTextContent("Desvincular");
    });

    it("serviço já começou: só o aviso da vaga inteira", () => {
      state.vacancies = [
        {
          ...vagaFechada(),
          job: { id: "job-1", status: "IN_PROGRESS" },
          ops: opsCom({ presence: presencaCom("STARTED", "Em andamento", { startedAt: new Date().toISOString() }) }),
        } as VacancyItem,
      ];
      expect(abrirCancelar()).not.toHaveTextContent("Desvincular");
    });

    it("vaga paga sem titular (ele já saiu): só o aviso da vaga inteira", () => {
      titular.list = [];
      state.vacancies = [
        { ...vagaAberta(), paymentStatus: "PAID", job: { id: "job-1", status: "SCHEDULED" }, ops: opsCom() } as VacancyItem,
      ];
      expect(abrirCancelar()).not.toHaveTextContent("Desvincular");
    });
  });

  // Revisão de 02/12: no suplente, a rota do "Desvincular" da candidatura reabria a vaga com a
  // titular nela e não tirava ninguém da lista. Desde 03/12 o suplente tem o "Desvincular
  // suplente" (troca da lista); trocar ou pôr outro continua na seção Suplentes.
  const JOAO = { ...ANA, id: "cand-joao", providerId: "p-joao", providerName: "João Lima", providerPhone: null };
  const listaComJoao = (over: Record<string, unknown> = {}) => ({
    enabled: true,
    canChoose: true,
    openCall: null,
    chosen: [
      { reserveId: "r1", candidacyId: "cand-joao", name: "João Lima", position: 1, status: "HELD", designatedBy: "CONTRACTOR" },
    ],
    ...over,
  });

  it("vaga aceita e ainda sem pagamento (suplente pendente): 'Desvincular suplente' na linha, não o da candidatura; controles dos suplentes logo abaixo", () => {
    titular.list = [ANA, { ...JOAO, status: "PENDING" }];
    reservas.data = listaComJoao();
    state.vacancies = [{ ...vagaFechada(), paymentStatus: "PENDING", ops: opsCom() } as VacancyItem];
    abrirModal();
    const linha = screen.getByTestId("linha-suplente");
    expect(linha).toHaveTextContent("João Lima");
    expect(within(linha).getByRole("button", { name: "Desvincular suplente: João Lima" })).toBeEnabled();
    expect(within(linha).queryByRole("button", { name: /Desvincular da vaga/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /Desvincular da vaga/ })).toHaveLength(1);
    // As regras e os botões dos suplentes ficam logo abaixo dos lugares, dentro de "Quem vai trabalhar".
    const bloco = screen.getByTestId("quem-vai-trabalhar");
    expect(within(bloco).getByTestId("secao-reservas")).toBeInTheDocument();
    expect(document.getElementById("suplentes-da-vaga")).not.toBeNull();
    // Três lugares fixos: o Suplente 2 aparece vazio.
    expect(within(bloco).getByTestId("lugar-vazio")).toHaveTextContent("Suplente 2 — vazio");
  });

  it("vaga paga (suplente 'não selecionado'): 'Desvincular suplente' na linha, com os controles dos suplentes abaixo", () => {
    titular.list = [ANA, { ...JOAO, status: "NOT_SELECTED" }];
    reservas.data = listaComJoao();
    state.vacancies = [
      {
        ...vagaFechada(),
        paymentStatus: "PAID",
        job: { id: "job-1", status: "SCHEDULED" },
        ops: opsCom({ presence: presencaCom("SCHEDULED", "Aguardando início") }),
      } as VacancyItem,
    ];
    abrirModal();
    const linha = screen.getByTestId("linha-suplente");
    expect(within(linha).getByRole("button", { name: "Desvincular suplente: João Lima" })).toBeEnabled();
    expect(within(linha).queryByRole("button", { name: /Desvincular da vaga/ })).toBeNull();
    expect(within(screen.getByTestId("quem-vai-trabalhar")).getByTestId("secao-reservas")).toBeInTheDocument();
  });

  it("chamada de suplente aberta: 'Desvincular suplente' apagado com o porquê; os controles dos suplentes continuam abaixo", () => {
    titular.list = [ANA, { ...JOAO, status: "NOT_SELECTED" }];
    reservas.data = listaComJoao({ openCall: { id: "call-1" } });
    state.vacancies = [{ ...vagaFechada(), paymentStatus: "PAID", job: { id: "job-1", status: "SCHEDULED" }, ops: opsCom() } as VacancyItem];
    abrirModal();
    const botao = within(screen.getByTestId("linha-suplente")).getByRole("button", { name: "Desvincular suplente: João Lima" });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAccessibleDescription(/chamada de suplente em andamento/);
    expect(screen.queryByRole("link", { name: "Trocar suplente" })).toBeNull();
  });

  it("sem Financeiro: a linha Pagamento não aparece", () => {
    state.vacancies = [{ ...vagaFechada(), job: { id: "job-1", status: "SCHEDULED" }, ops: opsCom({ payout: { status: "FAILED" } }) }];
    abrirModal();
    expect(screen.queryByTestId("linha-pagamento")).toBeNull();
  });

  it("com Financeiro: Pagamento no cartão do titular e não repetido no bloco fechado", () => {
    auth.finance = true;
    state.vacancies = [{ ...vagaFechada(), job: { id: "job-1", status: "SCHEDULED" }, ops: opsCom({ payout: { status: "FAILED" } }) }];
    abrirModal();
    const linha = screen.getByTestId("linha-pagamento");
    expect(linha).toHaveTextContent("Pagamento:");
    expect(screen.getAllByTestId("bloco-pagamento")).toHaveLength(1);
    expect(linha).toContainElement(screen.getByTestId("bloco-pagamento"));
  });

  it("com Financeiro e sem pagamento gerado: diz isso, sem pedir a rota do repasse", () => {
    auth.finance = true;
    state.vacancies = [{ ...vagaFechada(), job: { id: "job-1", status: "SCHEDULED" }, ops: opsCom() }];
    abrirModal();
    expect(screen.getByTestId("linha-pagamento")).toHaveTextContent("nenhum pagamento ao freelancer gerado ainda.");
    expect(screen.queryByTestId("bloco-pagamento")).toBeNull();
  });

  it("'O que fazer agora': as mesmas ações do painel, com o botão (P10)", () => {
    state.vacancies = [
      {
        ...vagaFechada(),
        providerPhone: "11987654321",
        job: { id: "job-1", status: "SCHEDULED" },
        ops: opsCom({ providerConfirmedAt: null }),
      },
    ];
    abrirModal();
    const bloco = screen.getByTestId("o-que-fazer-agora");
    expect(bloco).toHaveTextContent("urgente");
    expect(bloco).toHaveTextContent("Garantir a confirmação do freelancer");
    const wa = screen.getByRole("link", { name: /WhatsApp do freelancer/ });
    expect(wa.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/5511987654321/);
    // Ação antes de informação: o bloco vem antes de "Quem vai trabalhar".
    expect(bloco.compareDocumentPosition(screen.getByTestId("quem-vai-trabalhar")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("'O que fazer agora' sem pendência: 'Nada pendente agora.'", () => {
    const anteontem = new Date(Date.now() - 2 * 24 * 3600_000).toISOString();
    state.vacancies = [
      {
        ...vagaFechada(),
        startTime: anteontem,
        endTime: anteontem,
        job: { id: "job-1", status: "COMPLETED" },
        ops: opsCom({
          presence: presencaCom("ATTENDED", "Concluída · compareceu"),
          feedback: { contractor: true, provider: true },
          providerConfirmedAt: anteontem,
        }),
      },
    ];
    abrirModal();
    expect(screen.getByTestId("o-que-fazer-agora")).toHaveTextContent("Nada pendente agora.");
  });

  // Revisão ADM-2: o titular foi desvinculado depois do pagamento — a vaga volta a OPEN e o
  // serviço continua SCHEDULED. Nada de "Titular" fantasma nem "ligar para o freelancer".
  it("vaga sem titular (aberta com serviço): 'Vaga sem titular' no cartão e no Agora; só 'Repor'", () => {
    const daquiAUmaHora = new Date(Date.now() + 3600_000).toISOString();
    titular.list = [{ ...ANA, id: "cand-joao", providerId: "p-joao", providerName: "João Lima", status: "PENDING" }];
    state.vacancies = [
      vagaAberta({
        startTime: daquiAUmaHora,
        endTime: new Date(Date.now() + 6 * 3600_000).toISOString(),
        job: { id: "job-1", status: "SCHEDULED" },
        ops: opsCom({ presence: presencaCom("SCHEDULED", "Aguardando início"), pendingCandidacyCount: 1 }),
      }),
    ];
    abrirModal();
    const quem = screen.getByTestId("quem-vai-trabalhar");
    expect(quem).toHaveTextContent("Vaga sem titular");
    expect(quem).not.toHaveTextContent("Ainda não confirmou");
    expect(screen.queryByRole("button", { name: /Confirmar presença por ele/ })).toBeNull();
    expect(screen.getByTestId("bloco-agora")).toHaveTextContent("A vaga está sem titular.");
    expect(screen.getByTestId("bloco-agora")).not.toHaveTextContent("ainda não confirmou");
    const bloco = screen.getByTestId("o-que-fazer-agora");
    expect(bloco).toHaveTextContent("Repor o freelancer");
    expect(bloco).not.toHaveTextContent("Garantir a confirmação");
  });

  it("sem ops: sem o bloco 'O que fazer agora'", () => {
    abrirModal();
    expect(screen.queryByTestId("o-que-fazer-agora")).toBeNull();
  });
});

// Subida direta dos suplentes (F4): tirar o titular chama o suplente, e quem já aceitou ser chamado
// assume na hora. O suporte precisa saber antes de clicar e, depois, se o suplente foi chamado.
describe("'Desvincular freelancer' do titular e o suplente", () => {
  const JOAO_NA_LISTA = {
    enabled: true,
    canChoose: true,
    openCall: null,
    chosen: [
      { reserveId: "r1", candidacyId: "cand-joao", name: "João Lima", position: 1, status: "HELD", designatedBy: "CONTRACTOR" },
    ],
  };
  const AVISO = "Se houver suplente que já aceitou ser chamado, ele assume a vaga na hora.";

  function abrirDesvincularDaAna() {
    state.vacancies = [
      {
        ...vagaFechada(),
        job: { id: "job-1", status: "SCHEDULED" },
        ops: opsCom({ presence: presencaCom("SCHEDULED", "Aguardando início") }),
      } as VacancyItem,
    ];
    abrirModal();
    fireEvent.click(
      within(screen.getByTestId("cartao-titular")).getByRole("button", { name: "Desvincular da vaga: Ana Souza" }),
    );
    return dialogoDesvincular();
  }

  const conflito409 = () => {
    const err = new AxiosError("Conflict");
    err.response = {
      status: 409,
      data: { error: { code: "CANDIDACY_CHANGED", message: "mudou" } },
      statusText: "Conflict",
      headers: {},
      config: {} as never,
    };
    return err;
  };

  it("com suplente na lista: o diálogo avisa que ele assume na hora", () => {
    reservas.data = JOAO_NA_LISTA;
    const dialogo = abrirDesvincularDaAna();
    expect(within(dialogo).getByTestId("desvincular-aviso-suplente")).toHaveTextContent(AVISO);
  });

  it("sem suplente na lista: o diálogo é o de sempre, sem o aviso", () => {
    reservas.data = { chosen: [] };
    const dialogo = abrirDesvincularDaAna();
    expect(within(dialogo).queryByTestId("desvincular-aviso-suplente")).toBeNull();
    expect(dialogo).not.toHaveTextContent("assume a vaga na hora");
  });

  it("reserveCalled=true: avisa que o suplente foi chamado e fecha o diálogo", async () => {
    reservas.data = JOAO_NA_LISTA;
    remocao.mutateAsync.mockResolvedValue({ vacancyReopened: true, reserveCalled: true });
    const dialogo = abrirDesvincularDaAna();
    fireEvent.click(within(dialogo).getByRole("button", { name: /Confirmar desvínculo/ }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Ana Souza desvinculado. O suplente foi chamado."),
    );
    expect(screen.queryByRole("heading", { name: "Desvincular freelancer" })).toBeNull();
  });

  it("reserveCalled=false e vaga reaberta: mensagem de hoje, com a vaga reaberta", async () => {
    remocao.mutateAsync.mockResolvedValue({ vacancyReopened: true, reserveCalled: false });
    const dialogo = abrirDesvincularDaAna();
    fireEvent.click(within(dialogo).getByRole("button", { name: /Confirmar desvínculo/ }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Ana Souza desvinculado. Vaga reaberta para novos candidatos."),
    );
  });

  it("reserveCalled=false e vaga não reaberta (API anterior sem o campo): 'desvinculado da vaga'", async () => {
    remocao.mutateAsync.mockResolvedValue({ vacancyReopened: false });
    const dialogo = abrirDesvincularDaAna();
    fireEvent.click(within(dialogo).getByRole("button", { name: /Confirmar desvínculo/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Ana Souza desvinculado da vaga."));
  });

  it("409 CANDIDACY_CHANGED: avisa que a vaga mudou, NÃO diz que deu certo e mantém o diálogo aberto", async () => {
    remocao.mutateAsync.mockRejectedValue(conflito409());
    const dialogo = abrirDesvincularDaAna();
    const confirmar = within(dialogo).getByRole("button", { name: /Confirmar desvínculo/ });
    fireEvent.click(confirmar);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("A vaga mudou desde que você abriu. Atualize a página."),
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Desvincular freelancer" })).toBeInTheDocument();
    expect(within(dialogoDesvincular()).getByTestId("desvincular-mudou")).toHaveTextContent(
      "A vaga mudou desde que você abriu. Atualize a página.",
    );
    // Não convida a repetir o clique contra um estado que já não vale.
    expect(within(dialogoDesvincular()).getByRole("button", { name: /Confirmar desvínculo/ })).toBeDisabled();
  });
});
