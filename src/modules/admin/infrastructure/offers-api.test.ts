import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => http,
}));

import { getOfferChanges, getOffers, listFeesToReview, returnFee, returnFeeErrorMessage } from "./offers-api";
import { apiErrorOf } from "./api-error";
import { getSubscription, listSubscriptions } from "./subscriptions-api";

function apiError(status: number, data: unknown = {}) {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data,
  });
}

const ok = (data: unknown) => ({ data: { data } });

beforeEach(() => vi.resetAllMocks());

describe("getOffers", () => {
  it("lê novaActive e as ofertas", async () => {
    http.get.mockResolvedValue(
      ok({ novaActive: true, offers: [{ code: "PREMIUM_15", name: "Premium 15", monthlyPriceInCents: 14990 }] }),
    );
    await expect(getOffers()).resolves.toEqual({
      novaActive: true,
      offers: [{ code: "PREMIUM_15", name: "Premium 15", monthlyPriceInCents: 14990 }],
    });
    expect(http.get).toHaveBeenCalledWith("/offers");
  });

  it("API de hoje (404 de 'Loja não encontrada.'): null, sem erro", async () => {
    http.get.mockRejectedValue(apiError(404, { error: { code: "NOT_FOUND", message: "Loja não encontrada." } }));
    await expect(getOffers()).resolves.toBeNull();
  });

  it("200 com outro formato: null", async () => {
    http.get.mockResolvedValue(ok({ store: {} }));
    await expect(getOffers()).resolves.toBeNull();
  });

  it("500 e 403 não viram 'não há nada'", async () => {
    http.get.mockRejectedValue(apiError(500));
    await expect(getOffers()).rejects.toBeInstanceOf(AxiosError);
    http.get.mockRejectedValue(apiError(403));
    await expect(listFeesToReview()).rejects.toBeInstanceOf(AxiosError);
  });
});

describe("getOfferChanges", () => {
  it("lê o histórico da loja, com o id escapado", async () => {
    const item = { createdAt: "2026-12-28T10:00:00.000Z", source: "ADMIN", toName: "Premium 15", reason: "pedido" };
    http.get.mockResolvedValue(ok([item]));
    await expect(getOfferChanges("a/b")).resolves.toEqual([item]);
    expect(http.get).toHaveBeenCalledWith("/a%2Fb/offer-changes");
  });

  it("404: null", async () => {
    http.get.mockRejectedValue(apiError(404));
    await expect(getOfferChanges("s1")).resolves.toBeNull();
  });
});

describe("listFeesToReview", () => {
  it("lê os itens e conta o que veio fora do formato", async () => {
    const item = { vacancyId: "v1", reviewReason: "FROZEN", amountInCents: 1490, storeName: "Loja" };
    http.get.mockResolvedValue(ok([item, { reviewReason: "TO_RETURN" }]));
    await expect(listFeesToReview()).resolves.toEqual({ items: [item], unreadable: 1 });
    expect(http.get).toHaveBeenCalledWith("/fees-to-review");
  });

  it("404: null", async () => {
    http.get.mockRejectedValue(apiError(404));
    await expect(listFeesToReview()).resolves.toBeNull();
  });
});

describe("returnFee", () => {
  it("manda só o motivo", async () => {
    http.post.mockResolvedValue(ok({}));
    await returnFee("v1", "serviço não aconteceu");
    expect(http.post).toHaveBeenCalledWith("/fees/v1/return", { reason: "serviço não aconteceu" });
  });

  it("erro: diz o que houve e que nada foi devolvido", () => {
    const text = (error: unknown) => returnFeeErrorMessage(apiErrorOf(error));
    expect(text(apiError(403))).toBe("Só quem tem a permissão Financeiro devolve a taxa.");
    expect(text(apiError(404, { message: "Cannot POST /v1/admin/subscriptions/fees/v1/return" }))).toBe(
      "A devolução ainda não está disponível. Nada foi devolvido.",
    );
    expect(text(apiError(409, { error: { code: "X", message: "Esta taxa já foi devolvida." } }))).toBe(
      "Esta taxa já foi devolvida.",
    );
    expect(text(apiError(500, { message: "Internal server error" }))).toBe(
      "Não conseguimos confirmar a devolução. Confira a lista antes de tentar de novo.",
    );
  });
});

describe("lista e detalhe de Assinaturas", () => {
  const meta = { page: 1, pageSize: 20, total: 1, totalPages: 1 };

  it("resposta antiga igual", async () => {
    const row = { storeId: "s1", planCode: "ENTERPRISE", quota: null };
    http.get.mockResolvedValue({ data: { data: [row], meta } });
    await expect(listSubscriptions({})).resolves.toEqual({ rows: [row], meta });

    const detail = { store: { id: "s1" }, plan: { code: "FREE" }, quota: null };
    http.get.mockResolvedValue(ok(detail));
    await expect(getSubscription("s1")).resolves.toEqual(detail);
  });

  it("bloco novo estragado não chega à tela", async () => {
    http.get.mockResolvedValue({ data: { data: [{ storeId: "s1", display: "x" }], meta } });
    await expect(listSubscriptions({})).resolves.toEqual({ rows: [{ storeId: "s1" }], meta });
    http.get.mockResolvedValue(ok({ store: { id: "s1" }, display: 1 }));
    await expect(getSubscription("s1")).resolves.toEqual({ store: { id: "s1" } });
  });
});
