import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }),
}));

import { getContractorCounters, getContractorsForExport, getContractorsPage } from "./admin-lists-api";

/** A linha como a API manda (`ContractorRow`): sem documento, e-mail nem endereço. */
const row = {
  id: "c1",
  userId: "u1",
  companyName: null,
  contactName: "Ana",
  contactPhone: "",
  accountPhone: null,
  city: "Jundiaí",
  uf: "SP",
  segment: null,
  isActive: true,
  createdAt: "2026-12-01T00:00:00.000Z",
  jobs: 0,
  ticketMedio: null,
  avaliacao: null,
  referredByConsultant: null,
  referredByPartnership: null,
  signupOrigin: { referral: null, consultant: null, partnership: null, campaign: null, social: null, channel: null, utm: null },
  billingMode: "PREPAID",
  billingModeLabel: "Pré-pago",
  billingModeSince: null,
  billingStanding: null,
  isGrandesRedes: false,
  termsAcceptance: null,
};

beforeEach(() => get.mockReset());

describe("rotas de Empresas em páginas", () => {
  it("lista: caminho, parâmetros e linha só com o que a tela usa", async () => {
    get.mockResolvedValue({
      data: {
        data: [{ ...row, cnpj: "12345678000190" }],
        page: { limit: 50, nextCursor: null },
        total: { value: 1, approx: false },
      },
    });
    const page = await getContractorsPage({ limit: 50, uf: "SP", termsPending: "true", sort: "name" });
    expect(get.mock.calls[0][0]).toBe("/bars-restaurants/admin/lists/contractors");
    expect(get.mock.calls[0][1].params).toEqual({ limit: 50, uf: "SP", termsPending: "true", sort: "name" });
    expect(page.data[0]).not.toHaveProperty("cnpj");
    expect(page.data[0]).toMatchObject({ companyName: null, signupOrigin: row.signupOrigin });
  });

  it("contadores vêm dentro de data; termsPending pode ser nulo", async () => {
    const counters = { total: 493, termsPending: null, byUf: [{ uf: "SP", count: 400 }] };
    get.mockResolvedValue({ data: { data: counters } });
    await expect(getContractorCounters()).resolves.toEqual(counters);
    expect(get.mock.calls[0][0]).toBe("/bars-restaurants/admin/lists/contractors/counters");
  });

  it("planilha: a rota antiga, sem o limite de tempo do cliente e com o sinal de cancelar", async () => {
    get.mockResolvedValue({ data: { data: [] } });
    const signal = new AbortController().signal;
    await expect(getContractorsForExport(signal)).resolves.toEqual([]);
    expect(get).toHaveBeenCalledWith("/bars-restaurants/admin/contractors", { signal, timeout: 0 });
  });
});
