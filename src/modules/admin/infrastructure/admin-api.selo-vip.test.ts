import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Selo "VIP da loja" (cartão dcb1869b, 20/12/2026): a lista de candidatos da vaga traz
 * `provider.isVipOfContractor` só quando é `true`. O painel lê a resposta como ela vem (sem
 * conversão); quem decide desenhar o selo é a tela, com `=== true`.
 */
const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }),
}));

import { getVacancyCandidacies } from "./admin-api";

const linha = (id: string, provider: Record<string, unknown>) => ({
  id,
  providerId: `prov-${id}`,
  providerName: "Ester Amaral",
  providerPhone: null,
  providerEmail: null,
  status: "PENDING",
  createdAt: "2026-12-20T12:00:00.000Z",
  provider: { tier: "PRATA", tierLabel: "Prata", ...provider },
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getVacancyCandidacies: isVipOfContractor (selo VIP da loja)", () => {
  it("o campo chega dentro de provider, só em quem é VIP da loja", async () => {
    get.mockResolvedValue({
      data: { data: [linha("c1", { isVipOfContractor: true }), linha("c2", {})] },
    });

    const lista = await getVacancyCandidacies("v1");

    expect(get).toHaveBeenCalledWith("/vacancies/v1/candidacies");
    expect(lista[0].provider?.isVipOfContractor).toBe(true);
    expect(lista[1].provider).not.toHaveProperty("isVipOfContractor");
  });

  it("API de antes ou chave desligada (sem o campo): a lista sai como veio", async () => {
    const resposta = [linha("c1", {}), linha("c2", {})];
    get.mockResolvedValue({ data: { data: resposta } });

    expect(await getVacancyCandidacies("v1")).toEqual(resposta);
  });
});
