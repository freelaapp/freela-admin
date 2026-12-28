import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/modules/admin/infrastructure/billing-api", () => ({
  listAdminInvoices: vi.fn(),
  getBillingSummary: vi.fn(),
  getBillingCompanies: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/held-repasses-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/held-repasses-api")>()),
  listHeldRepasses: vi.fn(),
  releaseHeldRepasse: vi.fn(),
}));
const repasses = vi.hoisted(() => ({ data: [] as unknown[] }));
vi.mock("@/modules/admin/application/use-admin-repasses", () => ({
  useAdminRepasses: () => ({
    data: repasses.data,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

import { SUMMARY } from "@/modules/admin/application/billing.test-fixtures";
import { getBillingSummary } from "@/modules/admin/infrastructure/billing-api";
import {
  listHeldRepasses,
  type HeldRepasseItem,
  type HeldRepassesList,
  type HeldRepassesTotals,
} from "@/modules/admin/infrastructure/held-repasses-api";
import { FreelancerPayoutsView } from "./freelancer-payouts-view";

/** Hoje = ter 20/10/2026 10:00 em Brasília. */
const NOW = new Date("2026-10-20T13:00:00.000Z");

const ANA: HeldRepasseItem = {
  repasseId: "rep-ana",
  vacancyId: "ab12cd34-0000-0000-0000-000000000000",
  vacancyTitle: "Garçom",
  serviceDate: "2026-10-15",
  freelancer: { providerGlobalId: "pg-1", name: "Ana Souza", hasPixKey: true },
  company: { contractorUserId: "u-1", name: "Bar do Zé" },
  amountInCents: 9500,
  heldAt: "2026-10-16T02:00:00.000Z",
  expectedDate: "2026-10-19",
  effectiveDeadlineAt: "2026-10-23T03:00:00.000Z",
  invoice: { id: "inv-1", number: "FAT-2026-000123", status: "ISSUED", dueDate: "2026-10-19" },
  situation: "invoice_overdue",
  releaseAuthorized: false,
  calc: "teto = mín(prazo da retenção sex 23/10, bloqueio da fatura sex 23/10) = sex 23/10 00:00",
  source: "Repasse retido e a fatura do serviço.",
};

const JOAO: HeldRepasseItem = {
  ...ANA,
  repasseId: "rep-joao",
  vacancyId: "cd34ef56-0000-0000-0000-000000000000",
  vacancyTitle: "Cozinheiro",
  serviceDate: "2026-10-16",
  freelancer: { providerGlobalId: "pg-2", name: "João Lima", hasPixKey: false },
  amountInCents: 12000,
  expectedDate: "2026-10-26",
  effectiveDeadlineAt: "2026-10-30T03:00:00.000Z",
  invoice: null,
  situation: "awaiting_close",
};

const TOTALS: HeldRepassesTotals = {
  all: { count: 2, totalInCents: 21500 },
  awaitingClose: { count: 1, totalInCents: 12000 },
  invoiceOpen: { count: 0, totalInCents: 0 },
  invoiceOverdue: { count: 1, totalInCents: 9500 },
  releasing: { count: 0, totalInCents: 0 },
  deadline48h: { count: 0, totalInCents: 0 },
  calc: "fatura ainda aberta R$ 120,00 (1) + a vencer R$ 0,00 (0) + vencida R$ 95,00 (1) + liberando R$ 0,00 (0) = R$ 215,00 (2 retidos)",
  source: "Repasse retido (shared.repasses com status AWAITING_INVOICE).",
};

const list = (items: HeldRepasseItem[], totals: HeldRepassesTotals | null = TOTALS): HeldRepassesList => ({
  items,
  page: 1,
  pageSize: 200,
  total: items.length,
  hasMore: false,
  totals,
});

const BREAKDOWN = {
  onCompletion: { count: 40, valueInCents: 523170 },
  deadline: { count: 1, valueInCents: 9500 },
  admin: { count: 1, valueInCents: 9500 },
  invoiceCancelled: { count: 0, valueInCents: 0 },
};

function notFound(): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("falhou", "404", config, null, {
    status: 404,
    statusText: "",
    headers: {},
    config,
    data: { message: "Cannot GET /v1/admin/billing/held-repasses", statusCode: 404 },
  });
}

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <FreelancerPayoutsView />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  repasses.data = [];
  vi.mocked(listHeldRepasses).mockResolvedValue(list([ANA, JOAO]));
  vi.mocked(getBillingSummary).mockResolvedValue({
    ...SUMMARY,
    cards: { ...SUMMARY.cards, advanced: { ...SUMMARY.cards.advanced, breakdown: BREAKDOWN } },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Pagamentos aos freelancers — aguardando fatura", () => {
  it("três cards, cada um com a conta e a fonte", async () => {
    renderView();
    const held = await screen.findByTestId("kpi-held");
    expect(within(held).getByText("Retido aguardando fatura")).toBeInTheDocument();
    expect(within(held).getByText("R$ 215,00")).toBeInTheDocument();
    expect(within(held).getByText("2 pagamentos retidos · 1 com fatura vencida (R$ 95,00)")).toBeInTheDocument();
    expect(within(held).getByText(`Conta: ${TOTALS.calc}`)).toBeInTheDocument();

    const due = screen.getByTestId("kpi-due48h");
    expect(within(due).getByText("A Freela paga em até 2 dias se as empresas não pagarem")).toBeInTheDocument();
    expect(within(due).getByText("0 pagamentos · teto até qui 22/10 às 10:00")).toBeInTheDocument();

    const paid = await screen.findByTestId("kpi-paidByFreela");
    expect(within(paid).getByText("R$ 190,00")).toBeInTheDocument();
    expect(
      within(paid).getByText(
        "Conta: no teto R$ 95,00 (1) + Pagar agora R$ 95,00 (1) + fatura cancelada R$ 0,00 (0) = R$ 190,00",
      ),
    ).toBeInTheDocument();
  });

  it("lista do teto mais próximo, com fatura, previsto, garantido até e 'Pagar agora'", async () => {
    renderView();
    const table = await screen.findByTestId("data-table-desktop");
    expect(within(table).getByText("Pagamentos aguardando fatura, do teto mais próximo · Todas")).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Garantido até" })).toHaveAttribute("aria-sort", "ascending");
    expect(within(table).getByText("Ana Souza")).toBeInTheDocument();
    expect(within(table).getByRole("link", { name: "FAT-2026-000123" })).toHaveAttribute(
      "href",
      "/financeiro/faturas/inv-1",
    );
    expect(within(table).getByText("Vencida há 1 dia (venceu seg 19/10)")).toBeInTheDocument();
    expect(within(table).getByText("sex 23/10 às 00:00")).toBeInTheDocument();
    expect(within(table).getByText("em 3 dias")).toBeInTheDocument();
    expect(
      within(table).getByRole("button", { name: "Pagar agora R$ 95,00 para Ana Souza" }),
    ).toBeInTheDocument();
    // Sem chave Pix: sem botão, com o porquê.
    expect(within(table).getByText("sem chave Pix")).toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: /^Pagar agora .*João Lima/ })).not.toBeInTheDocument();
    expect(within(table).getByText(/João não tem chave Pix cadastrada/)).toBeInTheDocument();
    expect(within(table).getByText("Fatura ainda aberta: o serviço entra no próximo fechamento")).toBeInTheDocument();
    expect(screen.getByText("Mostrando 2 de 2 · R$ 215,00 nesta página")).toBeInTheDocument();
    // No celular, um cartão por pagamento.
    expect(within(screen.getByTestId("data-table-cards")).getAllByRole("listitem")).toHaveLength(2);
  });

  it("`hasPixKey` ausente: 'Pagar agora' visível (a API valida) e sem o alerta 'sem chave Pix'", async () => {
    const semCampo = {
      ...ANA,
      freelancer: { providerGlobalId: "pg-1", name: "Ana Souza", hasPixKey: null },
    };
    vi.mocked(listHeldRepasses).mockResolvedValue(list([semCampo]));
    renderView();
    const table = await screen.findByTestId("data-table-desktop");
    expect(
      await within(table).findByRole("button", { name: "Pagar agora R$ 95,00 para Ana Souza" }),
    ).toBeInTheDocument();
    expect(within(table).queryByText("sem chave Pix")).not.toBeInTheDocument();
  });

  it("a conta e a fonte das contagens dos chips também fora do hover (celular)", async () => {
    renderView();
    const summary = await screen.findByText("Ver a conta das contagens");
    const details = summary.closest("details") as HTMLElement;
    expect(within(details).getByText("Vencida: 1 pagamento = R$ 95,00")).toBeInTheDocument();
    expect(within(details).getByText(`Conta: ${TOTALS.calc}`)).toBeInTheDocument();
    expect(within(details).getByText(`Fonte: ${TOTALS.source}`)).toBeInTheDocument();
  });

  it("chips com a contagem no nome; trocar de chip pede a situação à API", async () => {
    renderView();
    const chips = await screen.findByRole("group", { name: "Situação da fatura" });
    expect(await within(chips).findByRole("button", { name: "Vencida, 1" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(within(chips).getByRole("button", { name: "Vencida, 1" }));
    await waitFor(() =>
      expect(listHeldRepasses).toHaveBeenLastCalledWith({ situation: "invoice_overdue", page: 1, pageSize: 200 }),
    );
    expect(within(chips).getByRole("button", { name: "Vencida, 1" })).toHaveAttribute("aria-pressed", "true");
  });

  it("'Pagar agora' abre o diálogo da linha", async () => {
    renderView();
    const table = await screen.findByTestId("data-table-desktop");
    fireEvent.click(within(table).getByRole("button", { name: "Pagar agora R$ 95,00 para Ana Souza" }));
    expect(screen.getByRole("heading", { name: "Pagar agora R$ 95,00 para Ana Souza?" })).toBeInTheDocument();
  });

  it("'Marcar como pago por fora' abaixo do 'Pagar agora', inclusive sem chave Pix; abre o diálogo", async () => {
    renderView();
    const table = await screen.findByTestId("data-table-desktop");
    expect(
      within(table).getByRole("button", {
        name: "Marcar como pago por fora o pagamento de R$ 120,00 para João Lima",
      }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(table).getByRole("button", {
        name: "Marcar como pago por fora o pagamento de R$ 95,00 para Ana Souza",
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Marcar R$ 95,00 de Ana Souza como pago por fora?" }),
    ).toBeInTheDocument();
  });

  it("liberado (fatura, teto ou outro admin): sem 'Marcar como pago por fora' — o Pix já está saindo", async () => {
    vi.mocked(listHeldRepasses).mockResolvedValue(
      list([{ ...ANA, releaseAuthorized: true, situation: "releasing" }]),
    );
    renderView();
    const table = await screen.findByTestId("data-table-desktop");
    expect(await within(table).findByText("Ana Souza")).toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: /Marcar como pago por fora/ })).not.toBeInTheDocument();
  });

  it("'Todos os repasses': nome, vaga, selo 'Pago por fora' e o botão só no Pix que falhou", async () => {
    repasses.data = [
      {
        id: "r-fora",
        vacancyId: "02390e9e-0655",
        jobId: "j-1",
        providerGlobalId: "pg-1",
        pixKey: "",
        pixKeyType: "",
        amountInCents: 12000,
        status: "COMPLETED",
        confirmedAt: "2026-11-23T15:00:00.000Z",
        createdAt: "2026-11-17T23:00:00.000Z",
        freelancerName: "Maria Vithorya",
        vacancyTitle: "Garçom",
        failureReason: null,
        paidExternally: {
          at: "2026-11-23T15:00:00.000Z",
          amountPaidInCents: 12000,
          reason: "Diego pagou por fora",
          proof: null,
          adminId: "adm",
          adminName: "Diego",
        },
      },
      {
        id: "r-falhou",
        vacancyId: "005eb27c-1aed",
        jobId: "j-2",
        providerGlobalId: "pg-2",
        pixKey: "x",
        pixKeyType: "CPF",
        amountInCents: 9500,
        status: "FAILED",
        confirmedAt: null,
        createdAt: "2026-11-17T23:00:00.000Z",
        freelancerName: "Guilherme Hiago",
        vacancyTitle: "Cozinheiro",
        failureReason: "chave Pix inválida",
        paidExternally: null,
      },
    ];
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Todos os repasses" }));
    const table = await screen.findByTestId("data-table-desktop");
    expect(within(table).getByText("Maria Vithorya")).toBeInTheDocument();
    const badge = within(table).getByText("Pago por fora");
    expect(badge).toHaveAttribute("title", "Pago por fora em 23/11 por Diego · R$ 120,00 · Diego pagou por fora");
    expect(
      within(table).queryByRole("button", {
        name: "Marcar como pago por fora o pagamento de R$ 120,00 para Maria Vithorya",
      }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      within(table).getByRole("button", {
        name: "Marcar como pago por fora o pagamento de R$ 95,00 para Guilherme Hiago",
      }),
    );
    expect(screen.getByText(/O Pix da Freela falhou: chave Pix inválida\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    // "Tentar pagar de novo": só no que falhou, e abre o diálogo daquela linha.
    const retry = within(table).getAllByRole("button", { name: /^Tentar pagar de novo/ });
    expect(retry).toHaveLength(1);
    fireEvent.click(retry[0]);
    expect(screen.getByRole("heading", { name: /Pagar R\$\s95,00 para Guilherme Hiago\?/ })).toBeInTheDocument();
  });

  it("falhou por falta de chave Pix (R$ 0,00): dá para pagar de novo; outro R$ 0,00 continua sem botão", async () => {
    vi.mocked(listHeldRepasses).mockResolvedValue(list([ANA]));
    const failed = (id: string, freelancerName: string, failureReason: string) => ({
      id,
      vacancyId: `${id}-0000-0000-0000-000000000000`,
      jobId: `job-${id}`,
      providerGlobalId: `prov-${id}`,
      pixKey: "",
      pixKeyType: "UNKNOWN",
      amountInCents: 0,
      status: "FAILED",
      confirmedAt: null,
      createdAt: "2026-12-27T06:12:00.000Z",
      freelancerName,
      vacancyTitle: "Atendente",
      failureReason,
      paidExternally: null,
    });
    repasses.data = [
      failed("fb3238c9", "Kim Sem Chave", "Freelancer não possui chave Pix padrão cadastrada."),
      failed("aa11bb22", "Outro Motivo", "Pagamento não encontrado"),
    ];
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Todos os repasses" }));
    const table = await screen.findByTestId("data-table-desktop");
    const retry = within(table).getAllByRole("button", { name: /^Tentar pagar de novo/ });
    expect(retry).toHaveLength(1);
    expect(retry[0]).toHaveAccessibleName("Tentar pagar de novo o valor da vaga para Kim Sem Chave");
    // Sem valor conhecido não há o que marcar como pago por fora.
    expect(within(table).queryByRole("button", { name: /^Marcar como pago por fora/ })).not.toBeInTheDocument();
    fireEvent.click(retry[0]);
    expect(screen.getByRole("heading", { name: "Pagar o valor da vaga para Kim Sem Chave?" })).toBeInTheDocument();
    expect(screen.getByText(/O sistema calcula na hora o que Kim Sem Chave tem a receber/)).toBeInTheDocument();
  });

  it("nenhum retido: texto verdadeiro com a regra ligada ou desligada", async () => {
    vi.mocked(listHeldRepasses).mockResolvedValue(
      list([], { ...TOTALS, all: { count: 0, totalInCents: 0 }, awaitingClose: { count: 0, totalInCents: 0 }, invoiceOverdue: { count: 0, totalInCents: 0 } }),
    );
    renderView();
    expect(await screen.findByText(/Nenhum pagamento aguardando fatura agora/)).toBeInTheDocument();
  });

  it("API de antes (sem totais e sem a composição do adiantado): os cards não aparecem", async () => {
    vi.mocked(listHeldRepasses).mockResolvedValue(list([ANA], null));
    vi.mocked(getBillingSummary).mockResolvedValue(SUMMARY);
    renderView();
    expect(await screen.findAllByText("Ana Souza")).not.toHaveLength(0);
    expect(screen.queryByTestId("kpi-held")).not.toBeInTheDocument();
    expect(screen.queryByTestId("kpi-paidByFreela")).not.toBeInTheDocument();
  });

  it("rota fora do ar (404): abre direto em 'Todos os repasses', sem aviso na frente nem erro", async () => {
    vi.mocked(listHeldRepasses).mockRejectedValue(notFound());
    repasses.data = [
      {
        id: "r-1",
        vacancyId: "ab12cd34-0000",
        jobId: "j-1",
        providerGlobalId: "pg-1234567890abcdef",
        pixKey: "",
        pixKeyType: "",
        amountInCents: 9500,
        status: "AWAITING_INVOICE",
        confirmedAt: null,
        createdAt: "2026-10-16T02:00:00.000Z",
      },
      {
        id: "r-2",
        vacancyId: "ef56ab12-0000",
        jobId: "j-2",
        providerGlobalId: "pg-abcdef",
        pixKey: "x",
        pixKeyType: "CPF",
        amountInCents: 12000,
        status: "CREDIT_UNKNOWN",
        confirmedAt: null,
        createdAt: "2026-10-16T02:00:00.000Z",
      },
    ];
    renderView();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Todos os repasses" })).toHaveAttribute("aria-pressed", "true"),
    );
    const table = await screen.findByTestId("data-table-desktop");
    expect(within(table).getByText("Aguardando a fatura")).toBeInTheDocument();
    expect(within(table).getByText("Em verificação")).toBeInTheDocument();
    expect(within(table).getByText("R$ 95,00")).toBeInTheDocument();
    expect(
      screen.queryByText("Os pagamentos aguardando fatura ainda não estão disponíveis neste ambiente."),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByTestId("kpi-held")).not.toBeInTheDocument();

    // O aviso calmo só se a pessoa escolher "Aguardando fatura".
    fireEvent.click(screen.getByRole("button", { name: "Aguardando fatura" }));
    expect(
      screen.getByText("Os pagamentos aguardando fatura ainda não estão disponíveis neste ambiente."),
    ).toBeInTheDocument();
  });
});
