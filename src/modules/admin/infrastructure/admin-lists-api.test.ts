import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get: http.get }),
}));

import {
  getAdminContractor,
  getContractorContacts,
  getContractorOptions,
  getFreelancersPage,
  getFreelancersReport,
  getOpenVacanciesBell,
  getPaymentsPage,
  getRepassesPage,
  getUsersPage,
} from "./admin-lists-api";

describe("rotas leves das listas do Admin", () => {
  beforeEach(() => {
    http.get.mockReset();
  });

  it("sino: lê a rota nova, sem parâmetro", async () => {
    http.get.mockResolvedValue({ data: { data: [{ id: "v1", company: null, title: "Garçom" }], truncated: false } });
    await expect(getOpenVacanciesBell()).resolves.toEqual({
      data: [{ id: "v1", company: null, title: "Garçom" }],
      truncated: false,
    });
    expect(http.get).toHaveBeenCalledWith("/bars-restaurants/admin/lists/open-vacancies-bell");
  });

  it("relatório: manda 'by' e recusa resposta de outro formato", async () => {
    http.get.mockResolvedValue({
      data: { by: "service", rows: [{ service: "garcom", count: 2 }], total: 2, computedAt: "2026-12-29T17:32:00.000Z" },
    });
    await expect(getFreelancersReport("service")).resolves.toMatchObject({ total: 2 });
    expect(http.get).toHaveBeenCalledWith("/bars-restaurants/admin/reports/freelancers", { params: { by: "service" } });

    http.get.mockResolvedValue({ data: { data: [] } });
    await expect(getFreelancersReport("top")).rejects.toThrow();
  });

  it("seletor: cada produto tem a sua rota; ids vão separados por vírgula", async () => {
    http.get.mockResolvedValue({ data: { data: [], hasMore: false } });
    await getContractorOptions("br", { q: "bar", limit: 20 });
    expect(http.get).toHaveBeenLastCalledWith("/bars-restaurants/admin/lists/contractors/options", {
      params: { q: "bar", limit: 20 },
      signal: undefined,
    });
    await getContractorOptions("casa", { ids: ["a", "b"] });
    expect(http.get).toHaveBeenLastCalledWith("/home-services/admin/lists/contractors/options", {
      params: { ids: "a,b" },
      signal: undefined,
    });
  });

  it("contatos e detalhe", async () => {
    http.get.mockResolvedValue({ data: { data: [] } });
    await getContractorContacts(["c1", "c2"]);
    expect(http.get).toHaveBeenLastCalledWith("/bars-restaurants/admin/lists/contractors/contacts", {
      params: { ids: "c1,c2" },
    });
    http.get.mockResolvedValue({ data: { data: { id: "c1" } } });
    await expect(getAdminContractor("c 1")).resolves.toEqual({ id: "c1" });
    expect(http.get).toHaveBeenLastCalledWith("/bars-restaurants/admin/contractors/c%201");
  });

  it("pagamentos: rota nova, parâmetros e sinal repassados, resposta conferida", async () => {
    const row = {
      id: "p1",
      createdAt: "2026-12-29T12:00:00.000Z",
      status: "COMPLETED",
      method: "PIX",
      provider: "openpix",
      amountInCents: 18000,
      serviceAmountInCents: 15000,
      correlationId: "corr-1",
      vacancyId: null,
      companyName: null,
    };
    const answer = { data: [row], page: { limit: 50, nextCursor: null }, total: { value: 1, approx: false } };
    http.get.mockResolvedValue({ data: answer });
    const signal = new AbortController().signal;
    await expect(getPaymentsPage({ limit: 50, status: "FAILED" }, signal)).resolves.toEqual(answer);
    expect(http.get).toHaveBeenLastCalledWith("/bars-restaurants/admin/lists/payments", {
      params: { limit: 50, status: "FAILED" },
      signal,
    });
    http.get.mockResolvedValue({ data: { data: [] } });
    await expect(getPaymentsPage({ limit: 50 })).rejects.toThrow();
  });

  it("repasses: rota nova, sem chave Pix no que sai da borda", async () => {
    const row = {
      id: "r1",
      createdAt: "2026-12-29T12:00:00.000Z",
      confirmedAt: null,
      status: "FAILED",
      amountInCents: 0,
      vacancyId: "v1",
      vacancyTitle: null,
      providerGlobalId: "pg1",
      freelancerName: "Ana",
      failureReason: null,
      missingPixKey: true,
      paidExternally: null,
    };
    http.get.mockResolvedValue({
      data: { data: [{ ...row, pixKey: "segredo" }], page: { limit: 50, nextCursor: "c" }, total: null },
    });
    const result = await getRepassesPage({ limit: 50, cursor: "c0" });
    expect(result.data).toEqual([row]);
    expect(http.get).toHaveBeenLastCalledWith("/bars-restaurants/admin/lists/repasses", {
      params: { limit: 50, cursor: "c0" },
      signal: undefined,
    });
  });
});

describe("Freelancers e Usuários em páginas", () => {
  beforeEach(() => {
    http.get.mockReset();
  });

  const page = (data: unknown[]) => ({
    data: { data, page: { limit: 50, nextCursor: null }, total: { value: data.length, approx: false } },
  });

  const freelancer = {
    id: "p1",
    userId: "u1",
    name: null,
    phone: null,
    email: null,
    jobTitle: null,
    services: [],
    bio: "Trabalho com eventos.",
    city: null,
    uf: null,
    isActive: true,
    banned: false,
    accountStatus: "ACTIVE",
    suspension: null,
    providerGlobalId: null,
    createdAt: "2026-09-02T12:00:00.000Z",
    userCreatedAt: "2026-09-01T12:00:00.000Z",
    trabalhos: 0,
    avaliacao: null,
    score: 50,
    lowPriority: false,
    lowPrioritySince: null,
    signupOrigin: { social: "google" },
    orientationStatus: null,
  };

  it("freelancers: rota nova, e a linha não perde campo (apresentação e as duas datas)", async () => {
    http.get.mockResolvedValue(page([freelancer]));
    const result = await getFreelancersPage({ limit: 50, status: "banned", sort: "createdAt" });
    expect(result.data[0]).toEqual(freelancer);
    expect(http.get).toHaveBeenCalledWith("/bars-restaurants/admin/lists/freelancers", {
      params: { limit: 50, status: "banned", sort: "createdAt" },
      signal: undefined,
    });
  });

  it("usuários: rota nova; conta só com telefone (sem e-mail) não derruba a página", async () => {
    const user = {
      id: "u1",
      email: null,
      name: null,
      phone: "+5511999990000",
      isActive: true,
      emailConfirmed: false,
      status: "ACTIVE",
      deletionFeedback: null,
      deletionRequestedAt: null,
      deletionScheduledAt: null,
      deletedAt: null,
      createdAt: "2026-09-01T12:00:00.000Z",
      updatedAt: "2026-09-01T12:00:00.000Z",
      referredByConsultant: null,
      referredByPartnership: null,
      signupOrigin: null,
    };
    http.get.mockResolvedValue(page([user]));
    const result = await getUsersPage({ limit: 50, status: "DELETED", q: "ana" });
    expect(result.data[0]).toEqual(user);
    expect(http.get).toHaveBeenCalledWith("/bars-restaurants/admin/lists/users", {
      params: { limit: 50, status: "DELETED", q: "ana" },
      signal: undefined,
    });
  });
});
