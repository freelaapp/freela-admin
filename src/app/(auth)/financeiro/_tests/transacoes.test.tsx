import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A aba Transações lida das rotas novas. Só o cliente HTTP é de mentira. */
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => http }));
vi.mock("next/navigation", () => import("@/modules/shared/application/fake-next-navigation"));

import { TransactionsTab } from "../_components/transactions-tab";

const LIST = "/bars-restaurants/admin/lists/finance-transactions";
const TOTALS = `${LIST}/totals`;
const RANGE = { from: "2026-12-01", to: "2026-12-29" };
const PERIOD = { from: "2026-12-01T00:00:00.000-03:00", to: "2026-12-29T23:59:59.999-03:00" };

const charge = {
  id: "t1",
  type: "entrada",
  kind: "charge",
  amountInCents: 12481,
  status: "COMPLETED",
  provider: "openpix",
  method: "PIX",
  vacancyId: "4ad35669-0000",
  reference: "corr-1",
  createdAt: "2026-12-10T12:00:00.000Z",
  party: "Bar Exemplo",
  isCash: true,
  label: null,
  vacancy: {
    id: "4ad35669-0000",
    module: "bars-restaurants",
    serviceType: "Garçom",
    date: null,
    contractorName: "Bar Exemplo",
    providerName: "Ana Souza",
    baseAmountInCents: 10000,
    freelancerAmountInCents: 9000,
    platformRevenueInCents: 1500,
  },
};
const repasse = { ...charge, id: "t2", type: "saida", kind: "repasse", amountInCents: 9000, party: "Ana Souza" };

const none = { count: 0, amountInCents: 0 };
const TOTALS_DATA = {
  count: 2,
  settledIn: 500000,
  settledOut: 300000,
  refunds: 10000,
  unsettledCount: 3,
  invoiced: { count: 2, amountInCents: 24962 },
  invoiceCredit: none,
  paidPlans: none,
  paidPlansNotActivated: none,
};

const h = { totals: TOTALS_DATA as typeof TOTALS_DATA | null, rows: [charge] as unknown[] };
const pageOf = (data: unknown[], nextCursor: string | null = null) => ({
  data: { data, page: { limit: 50, nextCursor }, total: { value: data.length, approx: false } },
});
const paramsOf = (path: string) => http.get.mock.calls.filter(([url]) => url === path).map(([, c]) => c.params);
const listParams = () => paramsOf(LIST).at(-1);
const totalsParams = () => paramsOf(TOTALS).at(-1);

function renderTab(props: Partial<React.ComponentProps<typeof TransactionsTab>> = {}) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <TransactionsTab range={RANGE} {...props} />
    </QueryClientProvider>,
  );
}
const table = () => screen.findByRole("table");

beforeEach(() => {
  cleanup();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/financeiro?aba=transacoes");
  h.totals = TOTALS_DATA;
  h.rows = [charge];
  http.get.mockReset();
  http.get.mockImplementation(async (url: string, config: { params: Record<string, string> }) => {
    if (url === TOTALS) {
      if (!h.totals) throw new Error("caiu");
      return { data: { data: h.totals } };
    }
    if (url !== LIST) throw new Error(`pedido inesperado: ${url}`);
    if (config.params.vacancyId && config.params.sort === "createdAt") {
      return config.params.cursor ? pageOf([repasse]) : pageOf([charge], "c2");
    }
    return pageOf(h.rows);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.innerWidth = 1024;
});

describe("Transações: lista e somas do banco", () => {
  it("lista e somas pedem o mesmo período (o dia inteiro de Brasília)", async () => {
    renderTab();
    await table();
    expect(listParams()).toEqual({ limit: 50, sort: "-createdAt", ...PERIOD });
    expect(totalsParams()).toEqual(PERIOD);
    expect(screen.getByText("Entradas liquidadas R$ 5.000,00", { normalizer: nbsp })).toBeInTheDocument();
    expect(screen.getByText("Saídas liquidadas R$ 3.000,00", { normalizer: nbsp })).toBeInTheDocument();
    expect(screen.getByText("Estornos R$ 100,00", { normalizer: nbsp })).toBeInTheDocument();
    expect(screen.getByText("Faturado (não é caixa) R$ 249,62", { normalizer: nbsp })).toBeInTheDocument();
    expect(screen.getByText(/3 não liquidadas/)).toBeInTheDocument();
    expect(screen.getByText("2 transações")).toBeInTheDocument();
    expect(screen.queryByText(/limitado a 1000/)).not.toBeInTheDocument();
  });

  it("a explicação do faturado não chama de venda o repasse pago por fora", async () => {
    renderTab();
    await table();
    const title = screen.getByText("Faturado (não é caixa) R$ 249,62", { normalizer: nbsp }).getAttribute("title");
    expect(title).toBe(
      "Linhas concluídas sem caixa. Vagas no faturado são venda: o dinheiro entra quando a fatura é paga (linha 'Fatura … paga'). Repasses pagos por fora (não saíram da Woovi) também contam aqui e não entram nas Saídas liquidadas.",
    );
  });

  it("busca e filtro vão iguais para a lista e para as somas", async () => {
    renderTab();
    await table();
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "exemplo" } });
    fireEvent.keyDown(screen.getByLabelText("Buscar"), { key: "Enter" });
    fireEvent.change(screen.getByLabelText("O que é"), { target: { value: "gorjeta" } });
    fireEvent.click(screen.getByRole("radio", { name: "Saídas" }));
    await waitFor(() => expect(totalsParams()).toEqual({ ...PERIOD, q: "exemplo", kind: "gorjeta", type: "saida" }));
    expect(listParams()).toEqual({ limit: 50, sort: "-createdAt", ...PERIOD, q: "exemplo", kind: "gorjeta", type: "saida" });
  });

  it("soma que não veio não vira R$ 0,00; tentar de novo soma", async () => {
    h.totals = null;
    renderTab();
    await table();
    expect(await screen.findByText("Não conseguimos somar agora. As linhas abaixo estão certas.")).toBeInTheDocument();
    expect(screen.queryByText(/Entradas liquidadas/)).not.toBeInTheDocument();
    expect(screen.queryByText("R$ 0,00", { normalizer: nbsp })).not.toBeInTheDocument();
    h.totals = TOTALS_DATA;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText(/Entradas liquidadas/)).toBeInTheDocument();
  });

  it("enquanto a soma não chega, 'Somando…'", async () => {
    http.get.mockImplementation(async (url: string) =>
      url === TOTALS ? new Promise(() => {}) : pageOf([charge]),
    );
    renderTab();
    await table();
    expect(screen.getByText("Somando…")).toBeInTheDocument();
  });

  it("'Atualizar' relê também as somas", async () => {
    renderTab();
    await table();
    await screen.findByText(/Entradas liquidadas/);
    const before = paramsOf(TOTALS).length;
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(paramsOf(TOTALS)).toHaveLength(before + 1));
  });

  it("o aviso de estreia só aparece acima de 1.000, e 'Entendi' o guarda", async () => {
    h.totals = { ...TOTALS_DATA, count: 1000 };
    renderTab();
    await screen.findByText("1.000 transações");
    expect(screen.queryByText(/Antes parava nas 1\.000 primeiras/)).not.toBeInTheDocument();
    cleanup();

    h.totals = { ...TOTALS_DATA, count: 1001 };
    renderTab();
    expect(await screen.findByText(/Antes parava nas 1\.000 primeiras/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(screen.queryByText(/Antes parava nas 1\.000 primeiras/)).not.toBeInTheDocument();
    cleanup();

    renderTab();
    await screen.findByText("1.001 transações");
    expect(screen.queryByText(/Antes parava nas 1\.000 primeiras/)).not.toBeInTheDocument();
  });

  it("vaga escolhida: lista e somas sem o período, e a tela diz", async () => {
    renderTab();
    fireEvent.click(within(await table()).getByTitle("Filtrar o fluxo desta vaga"));
    await waitFor(() => expect(totalsParams()).toEqual({ vacancyId: "4ad35669-0000" }));
    expect(listParams()).toEqual({ limit: 50, sort: "-createdAt", vacancyId: "4ad35669-0000" });
    expect(screen.getByText("Mostrando a vaga inteira, sem o período.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tirar o filtro da vaga 4ad35669" }));
    await waitFor(() => expect(totalsParams()).toEqual(PERIOD));
  });

  it("Estornos: tipo travado, sem o filtro de tipo, só os três 'o que é' de estorno", async () => {
    window.history.replaceState(null, "", "/financeiro?aba=estornos&type=entrada");
    renderTab({ fixedType: "estorno" });
    await table();
    expect(listParams()).toEqual({ limit: 50, sort: "-createdAt", ...PERIOD, type: "estorno" });
    expect(totalsParams()).toEqual({ ...PERIOD, type: "estorno" });
    expect(screen.queryByRole("radio", { name: "Saídas" })).not.toBeInTheDocument();
    const options = within(screen.getByLabelText("O que é")).getAllByRole("option");
    expect(options).toHaveLength(4);
  });

  it("ordena só por Data, no banco", async () => {
    renderTab();
    const headers = within(await table()).getAllByRole("columnheader");
    const sortable = headers.filter((th) => within(th).queryByRole("button"));
    expect(sortable.map((th) => th.textContent?.trim())).toEqual(["Data"]);
    expect(headers.map((th) => th.textContent?.trim())).toContain("Situação");
    expect(headers.map((th) => th.textContent?.trim())).toContain("Por onde passou");
    fireEvent.click(within(sortable[0]).getByRole("button"));
    await waitFor(() => expect(listParams()).toMatchObject({ sort: "createdAt" }));
  });

  it("o diálogo da vaga lê a rota nova até o fim, sem período nem tipo", async () => {
    renderTab();
    fireEvent.click(within(await table()).getByTitle("Abrir os detalhes da vaga"));
    expect(await screen.findByText("Movimentações desta vaga (2)")).toBeInTheDocument();
    expect(paramsOf(LIST).filter((p) => p.vacancyId)).toEqual([
      { limit: 100, sort: "createdAt", vacancyId: "4ad35669-0000" },
      { limit: 100, sort: "createdAt", vacancyId: "4ad35669-0000", cursor: "c2" },
    ]);
  });

  it("API antiga (sem a rota): não finge lista vazia", async () => {
    http.get.mockRejectedValue({ isAxiosError: true, response: { status: 404, data: {} } });
    renderTab();
    expect(await screen.findByText("Esta lista ainda não está disponível neste ambiente.")).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma transação neste período.")).not.toBeInTheDocument();
    // Sem linhas na tela, nada de somas nem de "as linhas abaixo estão certas".
    await waitFor(() => expect(paramsOf(TOTALS)).toHaveLength(1));
    expect(screen.queryByText(/As linhas abaixo estão certas/)).not.toBeInTheDocument();
    expect(screen.queryByText("Somando…")).not.toBeInTheDocument();
  });

  it("no celular, o cartão tem a descrição e os botões da vaga à vista", async () => {
    window.innerWidth = 360;
    vi.stubGlobal("matchMedia", () => ({ addEventListener: () => {}, removeEventListener: () => {} }));
    renderTab();
    expect(await screen.findByTitle("Abrir os detalhes da vaga")).toHaveClass("min-h-11");
    expect(screen.getByTitle("Filtrar o fluxo desta vaga")).toHaveClass("min-h-11");
    expect(screen.getByText("Cobrança", { ignore: "option" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

/** O `Intl` separa o "R$" com espaço que não quebra. */
function nbsp(text: string) {
  return text.replace(/\s+/g, " ").trim();
}
