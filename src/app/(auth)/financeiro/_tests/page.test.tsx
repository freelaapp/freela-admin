import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/infrastructure/billing-api", () => ({
  listAdminInvoices: vi.fn(),
  getBillingSummary: vi.fn(),
  getBillingCompanies: vi.fn(),
}));
// A aba Notas fiscais tem testes próprios; aqui só importa abrir pela URL.
vi.mock("../_components/fiscal-documents-view", () => ({
  FiscalDocumentsView: () => <div data-testid="fiscal-documents-view" />,
}));

const finance = vi.hoisted(() => ({
  summary: {} as Record<string, unknown>,
  summaryError: false,
  refetch: () => {},
}));
vi.mock("@/modules/admin/application/use-admin-finance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/application/use-admin-finance")>()),
  useFinanceSummary: () =>
    finance.summaryError
      ? { data: undefined, isLoading: false, isFetching: false, isError: true, refetch: finance.refetch }
      : { data: finance.summary, isLoading: false, isFetching: false, isError: false },
}));
vi.mock("next/navigation", () => import("@/modules/shared/application/fake-next-navigation"));
// As listas em páginas sem rede; os ganchos ficam os de verdade.
vi.mock("@/modules/admin/infrastructure/admin-lists-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/admin-lists-api")>()),
  getPaymentsPage: vi.fn(),
  getRepassesPage: vi.fn(),
  getTransactionsPage: vi.fn(),
  getTransactionTotals: vi.fn(),
}));
// A lista dos retidos (API #603) sem rede; os leitores do resumo ficam os de verdade.
vi.mock("@/modules/admin/infrastructure/held-repasses-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/held-repasses-api")>()),
  listHeldRepasses: vi.fn().mockResolvedValue({
    items: [],
    page: 1,
    pageSize: 200,
    total: 0,
    hasMore: false,
    totals: null,
  }),
}));
const counts = vi.hoisted(() => ({ getPendingCounts: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/pending-counts-api", () => counts);

import {
  COMPANIES,
  OVERDUE_INVOICE,
  SUMMARY,
} from "@/modules/admin/application/billing.test-fixtures";
import {
  getBillingCompanies,
  getBillingSummary,
  listAdminInvoices,
} from "@/modules/admin/infrastructure/billing-api";
import {
  getPaymentsPage,
  getRepassesPage,
  getTransactionsPage,
  getTransactionTotals,
  type TransactionTotals,
} from "@/modules/admin/infrastructure/admin-lists-api";
import FinanceiroPage from "../page";

const pageOf = <Row,>(data: Row[]) => ({
  data,
  page: { limit: 50, nextCursor: null },
  total: { value: data.length, approx: false },
});

const PAYMENT = {
  status: "COMPLETED",
  amountInCents: 12481,
  serviceAmountInCents: 9500,
  createdAt: "2026-10-10T12:00:00.000Z",
  vacancyId: null,
  companyName: null,
};

const none = { count: 0, amountInCents: 0 };
/** As somas vêm prontas da API; a regra de cada gaveta é testada lá. */
const TOTALS: TransactionTotals = {
  count: 0,
  settledIn: 0,
  settledOut: 0,
  refunds: 0,
  unsettledCount: 0,
  invoiced: none,
  invoiceCredit: none,
  paidPlans: none,
  paidPlansNotActivated: none,
};

const FINANCE_SUMMARY = {
  saldoWooviCents: 1000000,
  saldoAsaasCents: 0,
  saldoTotalCents: 1000000,
  entradasCents: 500000,
  saidasCents: 300000,
  estornosCents: 10000,
  lucroCents: 80000,
  gatewayFeesCents: 1700,
  entradasCount: 12,
  saidasCount: 10,
  estornosCount: 1,
  receivableCents: 676690,
  invoicedCents: 24962,
  invoicedCount: 2,
  lucroBasis: "COMPETENCIA",
  lucroLabel: "Lucro (por competência)",
  calc: {
    entradas: "pagamentos recebidos R$ 4.000,00 (sem o faturado) + faturas pagas R$ 1.000,00 = R$ 5.000,00",
    estornos: "pagamentos estornados (sem o faturado, que vira crédito na fatura) = R$ 100,00",
    lucro: "taxa da plataforma das vagas contratadas, faturadas inclusive R$ 900,00 − taxa Pix R$ 17,00 (20 × R$ 0,85) − bônus R$ 83,00 = R$ 800,00",
    receivable: "faturas em aberto R$ 4.661,50 + ainda não faturado R$ 2.105,40 = R$ 6.766,90",
    invoiced:
      "soma de 2 vagas aceitas no faturado no período (pagamento INVOICE concluído) = R$ 249,62; venda, não caixa: o dinheiro entra quando a fatura é paga",
    saidas: "repasses pagos R$ 2.900,00 (9) + bônus pagos R$ 100,00 (1) = R$ 3.000,00",
    liquido: "entradas R$ 5.000,00 − saídas R$ 3.000,00 − estornos R$ 100,00 = R$ 1.900,00",
  },
};

/** Botão de uma seção do Financeiro (as "abas"). */
const section = (name: string) =>
  within(screen.getByRole("group", { name: "Seções do Financeiro" })).findByRole("button", { name });

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <FinanceiroPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  counts.getPendingCounts.mockResolvedValue({ finance: null });
  finance.summary = FINANCE_SUMMARY;
  finance.summaryError = false;
  vi.mocked(getPaymentsPage).mockResolvedValue(pageOf([]));
  vi.mocked(getRepassesPage).mockResolvedValue(pageOf([]));
  vi.mocked(getTransactionsPage).mockResolvedValue(pageOf([]));
  vi.mocked(getTransactionTotals).mockResolvedValue(TOTALS);
  vi.mocked(getBillingCompanies).mockResolvedValue(COMPANIES);
  vi.mocked(getBillingSummary).mockResolvedValue(SUMMARY);
  vi.mocked(listAdminInvoices).mockResolvedValue({
    items: [OVERDUE_INVOICE],
    page: 1,
    pageSize: 20,
    total: 1,
    hasMore: false,
  });
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("Financeiro — aba Faturas", () => {
  it("aba Faturas (entre Pagamentos aos freelancers e Estornos) renderiza a InvoicesView", async () => {
    renderPage();

    const sections = screen.getByRole("group", { name: "Seções do Financeiro" });
    const tabs = within(sections).getAllByRole("button").map((t) => t.textContent);
    expect(tabs).toEqual([
      "Visão Geral",
      "Transações",
      "Pagamentos",
      "Pagamentos aos freelancers",
      "Empresas faturadas",
      "Faturas",
      "Notas fiscais",
      "Saldo Asaas",
      "Planos de assinatura",
      "Estornos & Cancelamentos",
    ]);
    fireEvent.click(within(sections).getByRole("button", { name: "Faturas" }));

    expect(within(sections).getByRole("button", { name: "Faturas" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(sections).getByRole("button", { name: "Visão Geral" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(await screen.findByText("A receber: faturas a vencer")).toBeInTheDocument();
    // Tabela (desktop) e cartões (celular) mostram a mesma fatura.
    expect(await screen.findAllByText("FAT-2026-000123")).toHaveLength(2);
    // A aba tem o próprio filtro (data de fechamento): a barra de período da página some.
    expect(screen.queryByText("Este mês")).not.toBeInTheDocument();
  });

  it("?aba=faturas abre direto na aba Faturas (volta do detalhe)", async () => {
    window.history.replaceState(null, "", "/financeiro?aba=faturas");
    renderPage();

    expect(await section("Faturas")).toHaveAttribute("aria-pressed", "true");
  });

  it("?aba=pagamentos-aos-freelancers abre direto nos pagamentos aos freelancers", async () => {
    window.history.replaceState(null, "", "/financeiro?aba=pagamentos-aos-freelancers");
    renderPage();

    expect(await section("Pagamentos aos freelancers")).toHaveAttribute("aria-pressed", "true");
  });

  it("?aba=repasses (nome antigo) abre os pagamentos aos freelancers", async () => {
    window.history.replaceState(null, "", "/financeiro?aba=repasses");
    renderPage();

    expect(await section("Pagamentos aos freelancers")).toHaveAttribute("aria-pressed", "true");
  });

  it("?aba=notas-fiscais abre direto nas notas fiscais", async () => {
    window.history.replaceState(null, "", "/financeiro?aba=notas-fiscais");
    renderPage();

    expect(await section("Notas fiscais")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("fiscal-documents-view")).toBeInTheDocument();
  });

  it("?aba=empresas-faturadas abre direto na lista das empresas", async () => {
    window.history.replaceState(null, "", "/financeiro?aba=empresas-faturadas");
    renderPage();

    expect(await section("Empresas faturadas")).toHaveAttribute("aria-pressed", "true");
  });

  it("alerta de pagamento em dobro com link", async () => {
    vi.mocked(getBillingSummary).mockResolvedValue({
      ...SUMMARY,
      doublePayments: {
        count: 1,
        text: "1 pagamento em dobro em outubro/2026 para devolver: FAT-2026-000123 (Bar do Zé).",
        calc: "",
        source: "",
        latest: [
          { invoiceId: "inv-123", number: "FAT-2026-000123", companyName: "Bar do Zé", at: "2026-10-21T12:00:00.000Z" },
        ],
      },
    });
    renderPage();
    fireEvent.click(await section("Faturas"));

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("link", { name: "Ver FAT-2026-000123" })).toHaveAttribute(
      "href",
      "/financeiro/faturas/inv-123",
    );
  });
});

describe("Financeiro — Visão Geral e Pagamentos", () => {
  it("Visão Geral: card 'A receber (faturado)' e 'Lucro (por competência)', com a conta", () => {
    renderPage();

    const receivable = screen.getByText("A receber (faturado)").closest(".flex.flex-col") as HTMLElement;
    expect(within(receivable).getByText("R$ 6.766,90")).toBeInTheDocument();
    expect(receivable).toHaveTextContent(
      "Conta: faturas em aberto R$ 4.661,50 + ainda não faturado R$ 2.105,40 = R$ 6.766,90",
    );
    const profit = screen.getByText("Lucro (por competência)").closest(".flex.flex-col") as HTMLElement;
    expect(profit).toHaveTextContent(
      "Conta: taxa da plataforma das vagas contratadas, faturadas inclusive R$ 900,00 − taxa Pix R$ 17,00 (20 × R$ 0,85) − bônus R$ 83,00 = R$ 800,00",
    );
    expect(screen.queryByText("Lucro (taxa da plataforma)")).not.toBeInTheDocument();
  });

  it("API sem o faturado: 'A receber (faturado)' indisponível e o Lucro com o rótulo de antes", () => {
    finance.summary = {
      ...FINANCE_SUMMARY,
      receivableCents: undefined,
      lucroLabel: undefined,
      calc: undefined,
    };
    renderPage();

    expect(screen.getByText("Lucro (taxa da plataforma)")).toBeInTheDocument();
    const receivable = screen.getByText("A receber (faturado)").closest(".flex.flex-col") as HTMLElement;
    expect(within(receivable).getByText("Indisponível")).toBeInTheDocument();
  });

  it("Pagamentos: INVOICE com 'Faturado (não é entrada de caixa)'", async () => {
    vi.mocked(getPaymentsPage).mockResolvedValue(
      pageOf([
        { ...PAYMENT, id: "p1", correlationId: "invoice-correlation-1", method: "INVOICE", provider: "internal" },
        { ...PAYMENT, id: "p2", correlationId: "pix-correlation-2", method: "PIX", provider: "openpix" },
      ]),
    );
    renderPage();
    fireEvent.click(await section("Pagamentos"));

    const table = await screen.findByRole("table");
    const invoiced = within(table).getByText("invoice-corr").closest("tr") as HTMLElement;
    expect(within(invoiced).getByText("Faturado (não é entrada de caixa)")).toBeInTheDocument();
    expect(within(invoiced).getByText("Faturado")).toBeInTheDocument();
    const pix = within(table).getByText("pix-correlat").closest("tr") as HTMLElement;
    expect(within(pix).getByText("Diária")).toBeInTheDocument();
    expect(within(pix).getByText("Pago")).toBeInTheDocument();
  });
});

describe("Financeiro — Empresas faturadas", () => {
  it("lista as empresas do faturado (sem barra de período) e 'Ver faturas' abre a aba Faturas filtrada", async () => {
    renderPage();
    fireEvent.click(await section("Empresas faturadas"));

    expect(await screen.findAllByText("Chopp e Espeto Valinhos")).toHaveLength(2);
    expect(screen.queryByText("Este mês")).not.toBeInTheDocument();
    const table = screen.getByRole("table");
    const row = within(table).getByText("Chopp e Espeto Valinhos").closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Ver faturas" }));

    expect(await section("Faturas")).toHaveAttribute("aria-pressed", "true");
    expect(
      await screen.findByRole("button", { name: "Tirar o filtro da empresa Chopp e Espeto Valinhos" }),
    ).toBeInTheDocument();
    expect(listAdminInvoices).toHaveBeenCalledWith(
      expect.objectContaining({ contractorUserId: "dono-valinhos" }),
    );
  });
});

describe("Financeiro — números do faturado e estados de erro", () => {
  it("Visão Geral: 'Faturado no período (não é caixa)' com a conta; Saídas e Líquido com a conta", () => {
    renderPage();

    const invoiced = screen
      .getByText("Faturado no período (não é caixa)")
      .closest(".flex.flex-col") as HTMLElement;
    expect(within(invoiced).getByText("R$ 249,62")).toBeInTheDocument();
    expect(invoiced).toHaveTextContent(`Conta: ${FINANCE_SUMMARY.calc.invoiced}`);
    const saidas = screen.getByText("Saídas (repasses + bônus)").closest(".flex.flex-col") as HTMLElement;
    expect(saidas).toHaveTextContent(`Conta: ${FINANCE_SUMMARY.calc.saidas}`);
    const liquido = screen.getByText("Líquido no período").closest(".flex.flex-col") as HTMLElement;
    expect(liquido).toHaveTextContent(`Conta: ${FINANCE_SUMMARY.calc.liquido}`);
  });

  it("Visão Geral com a API nova: cada card aberto em linhas que somam o número grande", () => {
    const L = (key: string, label: string, cents: number, count: number | null) => ({
      key,
      label,
      cents,
      count,
      help: `o que é ${label}`,
    });
    const block = (totalCents: number, totalLabel: string, lines: ReturnType<typeof L>[], outside: ReturnType<typeof L>[] = []) => ({
      totalCents,
      totalLabel,
      lines,
      outside,
      note: null,
    });
    finance.summary = {
      ...FINANCE_SUMMARY,
      breakdown: {
        entradas: block(500000, "Entradas", [
          L("pix_pago", "Pix pago pela empresa", 300000, 9),
          L("carteira", "Pago com o saldo da carteira", 100000, 2),
          L("fatura_pix", "Faturas pagas por Pix", 100000, 1),
          L("cartao", "Pago no cartão (cai na Asaas)", 0, 0),
        ]),
        saidas: block(300000, "Saídas", [L("repasses", "Repasses pagos aos freelancers", 300000, 10)], [
          L("pago_por_fora", "Pago por fora (não saiu da Woovi)", 49800, 3),
        ]),
        estornos: block(10000, "Estornos", [L("carteira", "Virou crédito na carteira da empresa", 10000, 1)]),
        liquido: block(190000, "Líquido no período", [
          L("entradas", "Entradas", 500000, 12),
          L("saidas", "Saídas", -300000, 10),
          L("estornos", "Estornos", -10000, 1),
        ]),
        caixaWoovi: block(100000, "Caixa da Woovi no período", [
          L("liquido", "Líquido no período (card acima)", 190000, null),
          L("estorno_carteira", "Estornos que viraram crédito na carteira", 10000, 1),
          L("pago_carteira", "Pagamentos com saldo da carteira", -100000, 2),
        ]),
        faturado: block(24962, "Faturado no período", [L("agendada", "Serviço agendado (ainda vai acontecer)", 24962, 2)]),
        lucro: block(80000, "Lucro", [
          L("taxa_percentual", "Taxa da Freela sobre o serviço (%)", 90000, 5),
          L("taxa_fixa", "Taxa fixa por vaga (Pix + saque)", 0, 0),
          L("tarifa_pix", "Tarifa do Pix (R$ 0,85 por Pix recebido)", -1700, 20),
          L("bonus", "Bônus de avaliação pagos", -8300, 1),
        ]),
        receber: block(676690, "A receber (faturado)", [
          L("abertas", "Faturas enviadas e ainda não pagas", 466150, null),
          L("nao_faturado", "Serviços feitos que vão na próxima fatura", 210540, null),
        ]),
        saldoWoovi: block(400000, "Sobra livre da Freela (no máximo)", [
          L("saldo", "Saldo na Woovi agora", 1000000, null),
          L("carteiras", "Crédito das empresas na carteira (é delas)", -600000, 3),
          L("repasses_devidos", "Repasses que ainda devemos aos freelancers", 0, 0),
        ]),
      },
    };
    renderPage();

    const entradas = screen.getByRole("group", { name: "Entradas" });
    expect(within(entradas).getAllByText("R$ 5.000,00").length).toBeGreaterThanOrEqual(2); // número grande + total
    expect(entradas).toHaveTextContent("Pix pago pela empresa");
    expect(entradas).toHaveTextContent("9 pagamentos");
    expect(entradas).toHaveTextContent("+ R$ 3.000,00");
    expect(entradas).not.toHaveTextContent("Pago no cartão"); // zerada some
    expect(entradas).toHaveTextContent("As linhas somadas dão exatamente o número do card.");

    const ponte = screen.getByRole("group", { name: "Do líquido ao caixa da Woovi" });
    expect(ponte).toHaveTextContent("− R$ 1.000,00");
    expect(ponte).toHaveTextContent("= Caixa da Woovi no período");

    const saidas = screen.getByRole("group", { name: "Saídas (repasses + bônus)" });
    expect(saidas).toHaveTextContent("Fora da soma (só para saber)");
    expect(saidas).toHaveTextContent("Pago por fora (não saiu da Woovi)");

    const saldo = screen.getByRole("group", { name: "Sobra livre na Woovi (o que é da Freela)" });
    expect(saldo).toHaveTextContent("Repasses que ainda devemos aos freelancers"); // aparece mesmo zerada
    expect(saldo).toHaveTextContent("= Sobra livre da Freela (no máximo)");

    // "A receber" aparece uma vez só: aberto em linhas, sem o card fechado de antes
    expect(screen.getAllByText("A receber (faturado)")).toHaveLength(1);
    expect(screen.getByRole("group", { name: "A receber (faturado)" })).toBeInTheDocument();

    // os cards antigos ("Ver a conta") saem quando a API manda as linhas
    expect(screen.queryByText("Entradas (bruto transacionado)")).not.toBeInTheDocument();
    // o "?" abre o que é a linha
    fireEvent.click(within(entradas).getByText("Pix pago pela empresa"));
    expect(within(entradas).getByText("o que é Pix pago pela empresa")).toBeVisible();
  });

  it("Visão Geral com a API de 13/12: Líquido pelo caixa da Woovi, Lucro e Faturado pela data do serviço", () => {
    const L = (key: string, label: string, cents: number, count: number | null) => ({
      key,
      label,
      cents,
      count,
      help: `o que é ${label}`,
    });
    const block = (totalCents: number, totalLabel: string, lines: ReturnType<typeof L>[], outside: ReturnType<typeof L>[] = []) => ({
      totalCents,
      totalLabel,
      lines,
      outside,
      note: null,
    });
    // Os números da conferência de 01 a 09/12/2026.
    finance.summary = {
      ...FINANCE_SUMMARY,
      liquidoCaixaCents: 68073,
      lucroServicoCents: 1729,
      invoicedServicoCents: 767345,
      breakdown: {
        entradas: block(843018, "Entradas", [L("pix_pago", "Pix pago pela empresa", 843018, 28)]),
        saidas: block(767315, "Saídas", [L("repasses", "Repasses pagos aos freelancers", 767315, 61)]),
        estornos: block(82295, "Estornos", [L("carteira", "Virou crédito na carteira da empresa", 82295, 6)]),
        liquido: block(-6592, "Líquido no período", [
          L("entradas", "Entradas", 843018, 28),
          L("saidas", "Saídas", -767315, 61),
          L("estornos", "Estornos", -82295, 6),
        ]),
        caixaWoovi: block(68073, "Caixa da Woovi no período", [
          L("liquido", "Conta antiga: entradas − saídas − estornos", -6592, null),
          L("depositos", "Depósitos Pix na carteira das empresas", 74665, 3),
        ]),
        liquidoCaixa: block(
          68073,
          "Líquido no período (caixa da Woovi)",
          [
            L("pix_vagas", "Vagas pagas por Pix", 190334, 15),
            L("fatura_pix", "Faturas pagas por Pix", 531804, 5),
            L("depositos", "Depósitos Pix na carteira das empresas", 130000, 3),
            L("mensalidades", "Mensalidades de plano pagas por Pix", 13980, 2),
            L("repasses", "Repasses pagos aos freelancers", -767315, 61),
            L("saques", "Saques que as empresas fizeram da carteira", -30730, 2),
            L("devolvido_pix", "Devoluções por Pix às empresas", 0, 0),
          ],
          [L("conta_antiga", "Pela conta antiga (entradas − saídas − estornos)", -6592, null)],
        ),
        faturado: block(1419050, "Faturado no período", [L("agendada", "Serviço agendado (ainda vai acontecer)", 1419050, 110)]),
        faturadoServico: block(767345, "Faturado no período (pela data do serviço)", [
          L("paga", "Fatura paga", 482675, 30),
          L("emitida", "Fatura enviada (falta pagar)", 17085, 1),
          L("proxima", "Vai na próxima fatura", 174275, 14),
          L("cancelada", "Fatura cancelada (não vai ser cobrada)", 93310, 6),
        ]),
        lucro: block(96544, "Lucro", [L("taxa_percentual", "Taxa da Freela sobre o serviço (%)", 96544, 29)]),
        lucroServico: block(
          1729,
          "Lucro (pela data do serviço)",
          [
            L("taxa_percentual", "Taxa da Freela sobre o serviço (%)", 75489, 20),
            L("taxa_fixa", "Taxa fixa por vaga (Pix + saque)", 13690, 74),
            L("mensalidades", "Mensalidades de plano pagas", 13980, 2),
            L("cupom_cortesia", "Cupom ou cortesia (a Freela repassou mais do que recebeu)", -41760, 1),
            L("nao_cobrado", "Serviço que não vai ser cobrado (fatura cancelada)", -58310, 6),
            L("tarifa_pix", "Tarifa do Pix (R$ 0,85 por Pix recebido)", -1360, 16),
            L("bonus", "Bônus de avaliação pagos", 0, 0),
          ],
          [L("nao_cobrado_por_fora", "Pago por fora em serviço não cobrado (não saiu da Woovi)", 33200, 2)],
        ),
        receber: null,
        saldoWoovi: null,
      },
    };
    renderPage();

    const liquido = screen.getByRole("group", { name: "Líquido no período (caixa da Woovi)" });
    expect(within(liquido).getAllByText("R$ 680,73").length).toBeGreaterThanOrEqual(2);
    expect(liquido).toHaveTextContent("Depósitos Pix na carteira das empresas");
    expect(liquido).toHaveTextContent("3 depósitos");
    expect(liquido).toHaveTextContent("− R$ 7.673,15");
    expect(liquido).not.toHaveTextContent("Devoluções por Pix"); // zerada some
    expect(liquido).toHaveTextContent("Pela conta antiga (entradas − saídas − estornos)");
    expect(liquido).toHaveTextContent("As linhas somadas dão exatamente o número do card.");
    // o card da regra antiga sai; a ponte fica, com o título novo
    expect(screen.queryByRole("group", { name: "Líquido no período" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Do cálculo antigo ao caixa da Woovi" })).toBeInTheDocument();

    const lucro = screen.getByRole("group", { name: "Lucro (pela data do serviço)" });
    expect(within(lucro).getAllByText("R$ 17,29").length).toBeGreaterThanOrEqual(2);
    expect(lucro).toHaveTextContent("2 mensalidades");
    expect(lucro).toHaveTextContent("Cupom ou cortesia");
    expect(lucro).toHaveTextContent("− R$ 583,10");
    expect(lucro).toHaveTextContent("Pago por fora em serviço não cobrado");
    expect(screen.queryByRole("group", { name: "Lucro (por competência)" })).not.toBeInTheDocument();

    const faturado = screen.getByRole("group", { name: "Faturado no período (pela data do serviço)" });
    expect(within(faturado).getAllByText("R$ 7.673,45").length).toBeGreaterThanOrEqual(2);
    expect(faturado).toHaveTextContent("6 vagas");
    expect(screen.queryByRole("group", { name: "Faturado no período (não é caixa)" })).not.toBeInTheDocument();
  });

  it("Visão Geral com erro: 'Tentar de novo', não cards zerados", () => {
    finance.summaryError = true;
    const refetch = vi.fn();
    finance.refetch = refetch;
    renderPage();

    expect(screen.getByText("Não conseguimos carregar o resumo financeiro.")).toBeInTheDocument();
    expect(screen.queryByText("Entradas (bruto transacionado)")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("Transações: faturado à parte, e o gateway do faturado é 'Faturado'", async () => {
    vi.mocked(getTransactionsPage).mockResolvedValue(
      pageOf([
        {
          id: "pay-fat",
          type: "entrada",
          kind: "invoiced",
          amountInCents: 12481,
          status: "COMPLETED",
          provider: "internal",
          method: "INVOICE",
          vacancyId: null,
          reference: null,
          createdAt: "2026-10-15T13:31:00.000Z",
          party: null,
          isCash: false,
          label: "Faturado (não é entrada de caixa)",
          vacancy: null,
        },
      ]),
    );
    vi.mocked(getTransactionTotals).mockResolvedValue({
      ...TOTALS,
      count: 3,
      settledIn: 141215,
      invoiced: { count: 1, amountInCents: 12481 },
    });
    renderPage();
    fireEvent.click(await section("Transações"));

    expect(await screen.findByText(/Entradas liquidadas R\$\s1\.412,15/)).toBeInTheDocument();
    expect(screen.getByText(/Faturado \(não é caixa\) R\$\s124,81/)).toBeInTheDocument();
    expect(screen.queryByText(/não liquidada/)).not.toBeInTheDocument();
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.queryByText("internal")).not.toBeInTheDocument();
  });

  it("Transações: plano pago por Pix tem contador próprio", async () => {
    vi.mocked(getTransactionTotals).mockResolvedValue({
      ...TOTALS,
      count: 3,
      paidPlans: { count: 2, amountInCents: 59800 },
      paidPlansNotActivated: { count: 1, amountInCents: 7990 },
    });
    renderPage();
    fireEvent.click(await section("Transações"));

    expect(await screen.findByText(/2 planos pagos \(R\$\s598,00\), fora das Entradas/)).toBeInTheDocument();
    expect(screen.getByText(/1 Pix de plano pago sem o plano ativado \(R\$\s79,90\)/)).toBeInTheDocument();
  });

  it("Pagamentos com erro: 'Tentar de novo', não tabela vazia", async () => {
    vi.mocked(getPaymentsPage).mockRejectedValue(new Error("caiu"));
    renderPage();
    fireEvent.click(await section("Pagamentos"));

    expect(await screen.findByText(/Não conseguimos carregar os pagamentos/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("Pagamentos: lê ao abrir a aba, de novo ao reabrir e no 'Atualizar'", async () => {
    renderPage();
    fireEvent.click(await section("Pagamentos"));
    expect(await screen.findByText("Nenhum pagamento ainda.")).toBeInTheDocument();
    expect(screen.getByText("Quando uma empresa pagar uma vaga, aparece aqui.")).toBeInTheDocument();
    expect(getPaymentsPage).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(getPaymentsPage).toHaveBeenCalledTimes(2));

    fireEvent.click(await section("Visão Geral"));
    fireEvent.click(await section("Pagamentos"));
    await waitFor(() => expect(getPaymentsPage).toHaveBeenCalledTimes(3));
  });

  it("Pagamentos: colunas e palavras novas; sem separação, valor do serviço e taxa são '—'", async () => {
    vi.mocked(getPaymentsPage).mockResolvedValue(
      pageOf([
        {
          ...PAYMENT,
          id: "p1",
          correlationId: "invoice-correlation-1",
          method: "INVOICE",
          provider: "internal",
          vacancyId: "v1",
          companyName: "Chopp e Espeto Valinhos",
        },
        {
          ...PAYMENT,
          id: "p2",
          status: "FAILED",
          serviceAmountInCents: 0,
          correlationId: "pix-correlation-2",
          method: "PIX",
          provider: "openpix",
          companyName: "Bar Exemplo",
        },
      ]),
    );
    renderPage();
    fireEvent.click(await section("Pagamentos"));

    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Empresa",
      "Forma",
      "Valor cobrado",
      "Valor do serviço",
      "Taxa",
      "Data",
      "Situação",
      "Tipo",
      "Código",
    ]);
    const invoiced = within(table).getByText("Chopp e Espeto Valinhos").closest("tr") as HTMLElement;
    expect(within(invoiced).getByText("Fatura")).toBeInTheDocument();
    expect(within(invoiced).getByText(/R\$\s124,81/)).toBeInTheDocument();
    expect(within(invoiced).getByText(/R\$\s95,00/)).toBeInTheDocument();
    expect(within(invoiced).getByText(/R\$\s29,81/)).toBeInTheDocument();
    const failed = within(table).getByText("Bar Exemplo").closest("tr") as HTMLElement;
    expect(within(failed).getByText("Falhou")).toBeInTheDocument();
    expect(within(failed).getAllByText("—")).toHaveLength(2);
    expect(screen.getByText("Mostrando todos os 2 pagamentos")).toBeInTheDocument();
  });
});

describe("Financeiro — a aba e os filtros ficam no endereço", () => {
  const paymentsParams = () => vi.mocked(getPaymentsPage).mock.calls.at(-1)![0];
  const repassesParams = () => vi.mocked(getRepassesPage).mock.calls.at(-1)![0];

  it("clicar numa aba troca o endereço inteiro", async () => {
    window.history.replaceState(null, "", "/financeiro?aba=faturas&sobra=1");
    renderPage();
    fireEvent.click(await section("Pagamentos"));
    expect(window.location.search).toBe("?aba=pagamentos");
    fireEvent.click(await section("Transações"));
    expect(window.location.search).toBe("?aba=transacoes");
    fireEvent.click(await section("Estornos & Cancelamentos"));
    expect(window.location.search).toBe("?aba=estornos");
    fireEvent.click(await section("Visão Geral"));
    expect(window.location.search).toBe("?aba=visao-geral");
  });

  it("F5 mantém a aba e o filtro (o link manda o filtro para a API)", async () => {
    window.history.replaceState(null, "", "/financeiro?aba=pagamentos&status=FAILED&method=PIX&from=2026-12-01");
    renderPage();

    expect(await section("Pagamentos")).toHaveAttribute("aria-pressed", "true");
    await screen.findByText("Nenhum pagamento com Falhou, Pix e de 01/12/2026.");
    expect(paymentsParams()).toEqual({ limit: 50, status: "FAILED", method: "PIX", from: "2026-12-01" });
  });

  it("filtro que não existe no link cai fora e avisa, sem chegar à API", async () => {
    window.history.replaceState(null, "", "/financeiro?aba=pagamentos&status=OUTRO&from=ontem");
    renderPage();

    expect(
      await screen.findByText("O link tinha um filtro que não existe mais. Mostramos a lista sem ele."),
    ).toBeInTheDocument();
    expect(paymentsParams()).toEqual({ limit: 50 });
    expect(window.location.search).toBe("?aba=pagamentos");
  });

  it("trocar de aba limpa o 'status': o de Pagamentos não vaza para os repasses", async () => {
    window.history.replaceState(null, "", "/financeiro?aba=pagamentos&status=FAILED");
    renderPage();
    await waitFor(() => expect(getPaymentsPage).toHaveBeenCalled());
    fireEvent.click(await section("Pagamentos aos freelancers"));
    fireEvent.click(await screen.findByRole("button", { name: "Todos os repasses" }));

    await waitFor(() => expect(getRepassesPage).toHaveBeenCalled());
    expect(repassesParams()).toEqual({ limit: 50 });
    expect(window.location.search).toBe("?aba=pagamentos-aos-freelancers&ver=todos");
  });
});

describe("Financeiro: número nas duas abas (fatia 1c)", () => {
  it("cada aba com o seu, para a soma do menu nunca ficar sem a conta", async () => {
    counts.getPendingCounts.mockResolvedValue({
      finance: { count: 11, withdrawals: 10, refusedNotes: 1, label: "x" },
    });
    renderPage();

    const sections = screen.getByRole("group", { name: "Seções do Financeiro" });
    expect(
      await within(sections).findByRole("button", {
        name: /^Pagamentos aos freelancers ?, 10 pendências\. 10 saques com falha\. Fonte: Financeiro\.$/,
      }),
    ).toBeInTheDocument();
    expect(
      within(sections).getByRole("button", {
        name: /^Notas fiscais ?, 1 pendência\. 1 nota recusada, de qualquer data\. Fonte: Financeiro\.$/,
      }),
    ).toBeInTheDocument();
  });

  it("sem dado, as abas ficam só com o nome", async () => {
    renderPage();

    expect(await section("Notas fiscais")).toHaveTextContent(/^Notas fiscais$/);
  });
});
