import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }),
}));

import { getTransactionsPage, getTransactionTotals, getVacancyTransactions } from "./admin-lists-api";

const LIST = "/bars-restaurants/admin/lists/finance-transactions";

/** A linha como a API manda. */
const row = {
  id: "t1",
  type: "entrada",
  kind: "charge",
  amountInCents: 12481,
  status: "COMPLETED",
  provider: "openpix",
  method: "PIX",
  vacancyId: "vac-1",
  reference: "corr-1",
  createdAt: "2026-12-10T12:00:00.000Z",
  party: "Bar Exemplo",
  isCash: true,
  label: null,
  vacancy: {
    id: "vac-1",
    module: "bars-restaurants",
    serviceType: "Garçom",
    date: "2026-12-11T00:00:00.000Z",
    contractorName: "Bar Exemplo",
    providerName: null,
    baseAmountInCents: 10000,
    freelancerAmountInCents: 9000,
    platformRevenueInCents: null,
  },
};
const page = (data: unknown[], nextCursor: string | null = null) => ({
  data: { data, page: { limit: 100, nextCursor }, total: { value: data.length, approx: false } },
});

beforeEach(() => get.mockReset());

describe("rotas do extrato", () => {
  it("lista: caminho, parâmetros e a linha inteira (nada que a tela use se perde)", async () => {
    get.mockResolvedValue(page([row]));
    const result = await getTransactionsPage({ limit: 50, type: "entrada", q: "bar" });
    expect(get.mock.calls[0][0]).toBe(LIST);
    expect(get.mock.calls[0][1].params).toEqual({ limit: 50, type: "entrada", q: "bar" });
    expect(result.data[0]).toEqual(row);
  });

  it("totais: rota própria, os mesmos filtros, dentro de data", async () => {
    const counted = { count: 0, amountInCents: 0 };
    const totals = {
      count: 1, settledIn: 12481, settledOut: 0, refunds: 0, unsettledCount: 0,
      invoiced: counted, invoiceCredit: counted, paidPlans: counted, paidPlansNotActivated: counted,
    };
    get.mockResolvedValue({ data: { data: totals } });
    await expect(getTransactionTotals({ type: "entrada" })).resolves.toEqual(totals);
    expect(get.mock.calls[0][0]).toBe(`${LIST}/totals`);
    expect(get.mock.calls[0][1].params).toEqual({ type: "entrada" });
  });

  it("vaga: segue o cursor até o fim, da mais antiga para a mais nova, sem período", async () => {
    get.mockResolvedValueOnce(page([row], "c2")).mockResolvedValueOnce(page([{ ...row, id: "t2" }]));
    const all = await getVacancyTransactions("vac-1");
    expect(all.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(get.mock.calls.map(([, config]) => config.params)).toEqual([
      { limit: 100, sort: "createdAt", vacancyId: "vac-1" },
      { limit: 100, sort: "createdAt", vacancyId: "vac-1", cursor: "c2" },
    ]);
  });
});
