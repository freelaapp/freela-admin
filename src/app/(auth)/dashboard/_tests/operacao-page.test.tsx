import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const metrics = vi.hoisted(() => ({
  totalFreelancers: 1200,
  activeFreelancers: 900,
  newFreelancersThisMonth: 37,
  freelancersByRole: [],
  totalCompanies: 85,
  activeCompanies: 80,
  newCompaniesThisMonth: 8,
  topCompanies: [],
  openVacancies: 3,
  closedVacancies: 10,
  cancelledVacancies: 2,
  scheduledJobs: 1,
  inProgressJobs: 0,
  completedJobs: 30,
  cancelledJobs: 1,
  jobsByCity: [],
  jobsByMonth: [],
  pendingCandidacies: 4,
  acceptedCandidacies: 20,
  rejectedCandidacies: 2,
  totalUsers: 1300,
  activeUsers: 1250,
  newUsersThisMonth: 45,
  totalFeedbacks: 10,
  averageRating: 4.5,
  totalRevenue: 500000,
  pendingRepasses: 0,
  completedRepasses: 12,
  filterOptions: { cities: [], roles: [] },
  simplified: {
    currentMonth: "2026-11",
    previousMonth: "2026-10",
    contractors: { total: 85, newThisMonth: 8 },
    freelancers: { total: 1200, newThisMonth: 37 },
    vacanciesCreated: { current: 40, previous: 32 },
    openVacanciesWithoutProvider: 2,
    completedJobs: { current: 30, previous: 24, total: 300 },
    vacanciesCancelledWithoutProvider: { current: 4, previous: 8 },
    noShows: { current: 3, previous: 5, jobsScheduledCurrent: 40, jobsScheduledPrevious: 35 },
    platformRevenue: { current: 50000, previous: 40000, total: 900000, gmvCurrent: 300000 },
  },
}));

vi.mock("@/modules/admin/application/use-admin-metrics", () => ({
  useAdminMetrics: () => ({ data: metrics, isLoading: false, isError: false }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ hasPermission: () => false }),
}));
vi.mock("@/modules/admin/application/use-orientation", () => ({
  useOrientationSummary: () => ({ data: undefined }),
}));

import OperacaoPage from "../operacao/page";

// Os gráficos (recharts) medem o contêiner com ResizeObserver, que o jsdom não tem.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

describe("Página Operação (o que saiu do dashboard)", () => {
  it("mantém os indicadores antigos, inclusive o não comparecimento, e volta ao dashboard", () => {
    render(<OperacaoPage />);
    expect(screen.getByRole("heading", { name: "Operação" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voltar ao dashboard/ })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByText("Freelancer Não Compareceu")).toBeInTheDocument();
    expect(screen.getByText("Vagas em Aberto sem Freelancer")).toBeInTheDocument();
    expect(screen.getByText("Vagas publicadas")).toBeInTheDocument();
    expect(screen.queryByText("Vagas Geradas")).not.toBeInTheDocument();
    // O card mostra a parte do Freela (receita) e, embaixo, o faturamento; o período anterior vem em R$.
    const receita = screen.getByText("Receita do app").closest("div.p-4") as HTMLElement;
    const texto = (receita.textContent ?? "").replace(/\s/g, " ");
    expect(texto).toContain("R$ 500,00");
    expect(texto).toContain("R$ 400,00 em");
    expect(texto).toContain("faturamento R$ 3.000,00");
    expect(screen.queryByText("Faturamento Total")).toBeNull();
    expect(screen.getByRole("button", { name: "Este mês" })).toHaveAttribute("aria-pressed", "true");
  });
});

// Lote de 01/12, item 1: com a chave `ADMIN_VACANCY_OPS_ENABLED` a API separa "Jobs em Andamento"
// (turno correndo, ou turno acabado com a presença já confirmada) de "Turno acabou · falta
// confirmar" (turno acabado, presença sem decisão); a falta confirmada com o serviço aberto sai dos
// dois (revisão ADMIN-1, API `b6059ac5`). A soma dos dois é o número de antes, sem as faltas
// confirmadas.
describe("Operação: Jobs em Andamento × Turno acabou", () => {
  const m = metrics as Record<string, unknown>;
  const split = (barsRestaurants: number, homeServices: number) => ({
    barsRestaurants,
    homeServices,
    total: barsRestaurants + homeServices,
  });
  const cardDe = (titulo: string) => screen.getByText(titulo).closest("div.p-4") as HTMLElement;

  afterEach(() => {
    delete m.inProgressShiftEndedJobs;
    delete m.byModule;
    m.inProgressJobs = 0;
  });

  it("sem o campo novo: só o card de sempre, sem 'Ver a conta'", () => {
    m.inProgressJobs = 6;
    render(<OperacaoPage />);
    fireEvent.click(screen.getByRole("button", { name: /Indicadores detalhados/ }));
    expect(screen.queryByText("Turno acabou · falta confirmar")).toBeNull();
    const card = cardDe("Jobs em Andamento");
    expect(card).toHaveTextContent("6");
    expect(within(card).queryByText("Ver a conta")).toBeNull();
  });

  it("com a quebra por módulo: os dois cards, Empresa e Casa, e a conta dizendo que a soma é a de antes", () => {
    m.inProgressJobs = 2;
    m.inProgressShiftEndedJobs = 3;
    m.byModule = {
      openVacancies: split(1, 0),
      closedVacancies: split(1, 0),
      cancelledVacancies: split(1, 0),
      scheduledJobs: split(1, 0),
      inProgressJobs: split(2, 1),
      inProgressShiftEndedJobs: split(3, 0),
      completedJobs: split(1, 0),
      pendingCandidacies: split(1, 0),
      acceptedCandidacies: split(1, 0),
      rejectedCandidacies: split(1, 0),
    };
    render(<OperacaoPage />);
    fireEvent.click(screen.getByRole("button", { name: /Indicadores detalhados/ }));
    const andamento = cardDe("Jobs em Andamento");
    const acabou = cardDe("Turno acabou · falta confirmar");
    expect(andamento).toHaveTextContent("3");
    expect(acabou).toHaveTextContent("3");
    expect(acabou).toHaveTextContent("Empresa + Casa · agora, inclui dias anteriores");
    const conta =
      'Conta: 3 em andamento (turno correndo, ou turno acabado com a presença já confirmada) + 3 com o turno acabado e a presença sem decisão = 6 serviços iniciados e não encerrados (Empresa + Casa): o número que o card "Jobs em Andamento" mostrava antes da separação, sem as faltas confirmadas.';
    expect(within(andamento).getByText(conta)).toBeInTheDocument();
    expect(within(acabou).getByText(conta)).toBeInTheDocument();
    expect(within(acabou).getByText(/^Fonte: serviços com check-in e sem encerramento agora/)).toBeInTheDocument();
    expect(
      within(acabou).getByText(/a presença é a resposta do "Compareceu\?" \(e do suporte\) de cada serviço\.$/),
    ).toBeInTheDocument();
    expect(within(acabou).getByLabelText("Sobre: Turno acabou · falta confirmar")).toHaveAttribute(
      "title",
      'Serviços iniciados com o turno já acabado e a presença ainda sem decisão (a empresa não respondeu, ou o caso está com o freelancer ou o suporte). Com a presença já confirmada, o serviço fica em "Jobs em Andamento"; a falta confirmada não entra em nenhum dos dois. Inclui serviços de dias anteriores.',
    );
    expect(within(andamento).getByLabelText("Sobre: Jobs em Andamento")).toHaveAttribute(
      "title",
      'Serviços acontecendo AGORA: o freelancer fez check-in e o turno ainda não acabou. Inclui também o serviço com a presença já confirmada que ainda não foi finalizado. Os de turno acabado com a presença sem decisão estão no card "Turno acabou · falta confirmar"; a falta confirmada não entra em nenhum dos dois.',
    );
  });

  it("só o campo de topo (sem quebra): conta só de Empresa nos dois lados", () => {
    m.inProgressJobs = 4;
    m.inProgressShiftEndedJobs = 1;
    render(<OperacaoPage />);
    fireEvent.click(screen.getByRole("button", { name: /Indicadores detalhados/ }));
    const acabou = cardDe("Turno acabou · falta confirmar");
    expect(acabou).toHaveTextContent("BR · agora, inclui dias anteriores");
    expect(
      within(acabou).getByText(
        'Conta: 4 em andamento (turno correndo, ou turno acabado com a presença já confirmada) + 1 com o turno acabado e a presença sem decisão = 5 serviços iniciados e não encerrados (Empresa): o número que o card "Jobs em Andamento" mostrava antes da separação, sem as faltas confirmadas.',
      ),
    ).toBeInTheDocument();
  });
});


// Pedido do Denner (28/12/2026): parte e todo da porcentagem têm de ser do mesmo conjunto. A conta vem
// da API (`simplified.shares`); sem ela, os cards ficam como antes.
describe("Operação: porcentagem de canceladas e de faltas", () => {
  const s = metrics.simplified as Record<string, unknown>;
  const ratio = (numerator: number, denominator: number) => ({
    value: denominator ? numerator / denominator : null,
    numerator,
    denominator,
  });
  const cardDe = (titulo: string) => screen.getByText(titulo).closest("div.p-4") as HTMLElement;

  afterEach(() => {
    delete s.shares;
  });

  it("com a conta da API: usa as canceladas entre as publicadas e as faltas entre os que já começaram", () => {
    s.shares = {
      cancelledOfPublished: { current: ratio(2, 40), previous: ratio(4, 32) },
      noShowOfStarted: { current: ratio(1, 25), previous: ratio(3, 30) },
    };
    render(<OperacaoPage />);
    const cancelled = cardDe("Vagas Canceladas sem Freelancer");
    expect(cancelled).toHaveTextContent("5,0% das 40 vagas publicadas (2 que nunca tiveram freelancer)");
    const missed = cardDe("Freelancer Não Compareceu");
    expect(missed).toHaveTextContent("4,0% dos 25 serviços que já começaram (1 com falta)");
    expect(missed).not.toHaveTextContent("jobs da janela");
  });

  it("sem serviço começado na janela: nenhuma porcentagem", () => {
    s.shares = {
      cancelledOfPublished: { current: ratio(0, 40), previous: ratio(4, 32) },
      noShowOfStarted: { current: ratio(0, 0), previous: ratio(3, 30) },
    };
    render(<OperacaoPage />);
    expect(cardDe("Freelancer Não Compareceu")).not.toHaveTextContent("que já começaram");
  });

  it("API antiga: os textos de sempre", () => {
    render(<OperacaoPage />);
    expect(cardDe("Vagas Canceladas sem Freelancer")).toHaveTextContent("10,0% das vagas publicadas");
    expect(cardDe("Freelancer Não Compareceu")).toHaveTextContent("7,5% dos 40 jobs da janela");
  });
});
