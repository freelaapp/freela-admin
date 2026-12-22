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

import {
  getPlanPrices,
  getRenewalCharge,
  openRenewalCharge,
  removePlanPrice,
  setPlanPrice,
} from "./subscriptions-api";

function apiError(status: number, data: unknown = {}) {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data,
  });
}

/** Os exemplos da seção 4.1 do desenho (08-preco-combinado.md), literais. */
const VIP = {
  planCode: "VIP",
  planName: "Vip",
  isActive: true,
  catalogPriceInCents: 6990,
  storePriceInCents: null,
  chargedPriceInCents: 6990,
  source: "CATALOG",
  updatedAt: null,
  updatedByAdminEmail: null,
};
const PREMIUM = {
  planCode: "ENTERPRISE",
  planName: "Premium",
  isActive: true,
  catalogPriceInCents: 29900,
  storePriceInCents: 19900,
  chargedPriceInCents: 19900,
  source: "STORE",
  updatedAt: "2026-12-21T15:10:00.000Z",
  updatedByAdminEmail: "x@freela.com",
};
const OPEN_RENEWAL = {
  id: "r-1",
  kind: "RENEWAL",
  planCode: "ENTERPRISE",
  amountInCents: 29900,
  currentPriceInCents: 19900,
  priceChanged: true,
  expiresAt: "2027-01-23T02:59:59.999Z",
  coversPeriodStart: "2027-01-20T02:59:59.999Z",
  coversPeriodEnd: "2027-02-20T02:59:59.999Z",
  createdByAdminEmail: null,
  displayStatus: "AWAITING_PAYMENT",
};

const RENEWAL_CHARGE = {
  id: "r-2",
  planCode: "ENTERPRISE",
  amountInCents: 19900,
  status: "PENDING",
  displayStatus: "AWAITING_PAYMENT",
  brCode: "00020126…",
  qrCodeImage: "https://api.woovi.com/qr/r-2.png",
  paymentLinkUrl: "https://woovi.com/pay/r-2",
  expiresAt: "2027-01-23T02:59:59.999Z",
  paidAt: null,
  createdAt: "2026-12-21T15:20:00.000Z",
  createdByAdminEmail: "x@freela.com",
  cancelledAt: null,
  cancelledByAdminEmail: null,
  kind: "RENEWAL",
  coversPeriodStart: "2027-01-20T02:59:59.999Z",
  coversPeriodEnd: "2027-02-20T02:59:59.999Z",
  coversFromDate: "2027-01-20",
  coversUntilDate: "2027-02-19",
  currentPriceInCents: 19900,
  priceChanged: false,
};

beforeEach(() => vi.clearAllMocks());

describe("preço combinado: leitura", () => {
  it("lê os planos e os Pix em aberto, ignorando campo a mais", async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          storeId: "store-1",
          prices: [{ ...VIP, novo: 1 }, PREMIUM],
          openCharges: [{ ...OPEN_RENEWAL, outro: true }],
          extra: "x",
        },
      },
    });

    const out = await getPlanPrices("store-1");

    expect(http.get).toHaveBeenCalledWith("/store-1/plan-prices");
    expect(out?.prices).toEqual([VIP, PREMIUM]);
    expect(out?.openCharges).toEqual([OPEN_RENEWAL]);
  });

  it("opcionais ausentes viram valores seguros (sem Pix em aberto, plano ativo, sem preço)", async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          storeId: "store-1",
          prices: [
            {
              planCode: "VIP",
              catalogPriceInCents: 6990,
              chargedPriceInCents: 6990,
              source: "CATALOG",
            },
          ],
        },
      },
    });

    const out = await getPlanPrices("store-1");

    expect(out?.openCharges).toEqual([]);
    expect(out?.prices[0]).toEqual({
      planCode: "VIP",
      planName: null,
      isActive: true,
      catalogPriceInCents: 6990,
      storePriceInCents: null,
      chargedPriceInCents: 6990,
      source: "CATALOG",
      updatedAt: null,
      updatedByAdminEmail: null,
    });
  });

  it("`priceChanged` ausente é calculado pelos dois valores", async () => {
    const { priceChanged: _omit, ...withoutFlag } = OPEN_RENEWAL;
    void _omit;
    http.get.mockResolvedValue({
      data: {
        data: {
          storeId: "store-1",
          prices: [],
          openCharges: [withoutFlag, { ...withoutFlag, id: "u-1", currentPriceInCents: 29900 }],
        },
      },
    });

    const out = await getPlanPrices("store-1");

    expect(out?.openCharges.map((c) => c.priceChanged)).toEqual([true, false]);
  });

  it("plano sem o valor cobrado é recusado na fronteira (dinheiro não aparece chutado)", async () => {
    const { chargedPriceInCents: _omit, ...withoutCharged } = PREMIUM;
    void _omit;
    http.get.mockResolvedValue({
      data: { data: { storeId: "store-1", prices: [withoutCharged], openCharges: [] } },
    });

    await expect(getPlanPrices("store-1")).rejects.toThrow();
  });

  it("404 (API anterior a esta entrega) vira indisponível; outro erro sobe", async () => {
    http.get.mockRejectedValueOnce(apiError(404, { error: { message: "Cannot GET" } }));
    await expect(getPlanPrices("store-1")).resolves.toBeNull();

    http.get.mockRejectedValueOnce(apiError(500));
    await expect(getPlanPrices("store-1")).rejects.toBeInstanceOf(AxiosError);
  });
});

describe("preço combinado: gravar e tirar", () => {
  it("PUT manda só { amountInCents, reason } com o plano na URL", async () => {
    http.put.mockResolvedValue({
      data: { data: { price: PREMIUM, changed: true, openCharges: [OPEN_RENEWAL] } },
    });

    const out = await setPlanPrice("store-1", "ENTERPRISE", {
      amountInCents: 19900,
      reason: "Desconto combinado pelo Diego",
    });

    expect(http.put).toHaveBeenCalledTimes(1);
    expect(http.put).toHaveBeenCalledWith("/store-1/plan-prices/ENTERPRISE", {
      amountInCents: 19900,
      reason: "Desconto combinado pelo Diego",
    });
    expect(out.changed).toBe(true);
    expect(out.price).toEqual(PREMIUM);
    expect(out.openCharges).toEqual([OPEN_RENEWAL]);
  });

  it("DELETE leva só { reason } no corpo; `openCharges` ausente vira lista vazia", async () => {
    http.delete.mockResolvedValue({
      data: { data: { price: { ...PREMIUM, storePriceInCents: null, chargedPriceInCents: 29900, source: "CATALOG" }, changed: false } },
    });

    const out = await removePlanPrice("store-1", "ENTERPRISE", "Fim do desconto");

    expect(http.delete).toHaveBeenCalledWith("/store-1/plan-prices/ENTERPRISE", {
      data: { reason: "Fim do desconto" },
    });
    expect(out.changed).toBe(false);
    expect(out.openCharges).toEqual([]);
  });
});

describe("troca de preço de loja com cartão (seção 9.2)", () => {
  const changeWith = async (extra: object) => {
    http.put.mockResolvedValue({ data: { data: { price: PREMIUM, changed: true, ...extra } } });
    return setPlanPrice("store-1", "ENTERPRISE", { amountInCents: 19900, reason: "Desconto" });
  };

  it("lê o cartão ligado e o link em aberto; sem o campo ou nulo, sem cartão", async () => {
    expect((await changeWith({ card: { status: "ON", amountInCents: 29900 } })).card).toEqual({
      status: "ON",
      amountInCents: 29900,
    });
    expect((await changeWith({ card: { status: "PENDING", amountInCents: 29900 } })).card).toEqual({
      status: "PENDING",
      amountInCents: 29900,
    });
    expect((await changeWith({ card: null })).card).toBeNull();
    expect((await changeWith({})).card ?? null).toBeNull();
  });

  it("cartão em formato estranho não derruba a leitura: o preço já foi salvo", async () => {
    const out = await changeWith({ card: { status: "NOVO", amountInCents: 29900 } });
    expect(out.changed).toBe(true);
    expect(out.card).toBeNull();
  });
});

describe("Pix da renovação", () => {
  const VIEW = {
    preview: {
      planCode: "ENTERPRISE",
      planName: "Premium",
      amountInCents: 19900,
      catalogPriceInCents: 29900,
      source: "STORE",
      coversPeriodStart: "2027-01-20T02:59:59.999Z",
      coversPeriodEnd: "2027-02-20T02:59:59.999Z",
      coversFromDate: "2027-01-20",
      coversUntilDate: "2027-02-19",
      expiresAt: "2027-01-23T02:59:59.999Z",
    },
    blocked: null,
    live: null,
    recent: [],
  };

  it("lê a prévia, o bloqueio, o Pix em aberto e os últimos", async () => {
    http.get.mockResolvedValue({
      data: { data: { ...VIEW, live: { ...RENEWAL_CHARGE, stale: true }, recent: [RENEWAL_CHARGE] } },
    });

    const out = await getRenewalCharge("store-1");

    expect(http.get).toHaveBeenCalledWith("/store-1/renewal-charge");
    expect(out?.preview).toEqual(VIEW.preview);
    expect(out?.blocked).toBeNull();
    expect(out?.live?.stale).toBe(true);
    expect(out?.recent[0].stale).toBe(false);
    expect(out?.recent[0].coversFromDate).toBe("2027-01-20");
  });

  it("aceita resposta mínima (bloqueado, sem Pix) e campo a mais", async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          blocked: { code: "UNDER_COURTESY", message: "Esta empresa está em cortesia.", extra: 1 },
          novo: true,
        },
      },
    });

    const out = await getRenewalCharge("store-1");

    expect(out).toEqual({
      preview: null,
      blocked: { code: "UNDER_COURTESY", message: "Esta empresa está em cortesia." },
      live: null,
      recent: [],
    });
  });

  it("Pix sem os campos novos (kind, ciclo, valor de agora) ainda é lido", async () => {
    const {
      kind: _k,
      coversPeriodStart: _s,
      coversPeriodEnd: _e,
      coversFromDate: _f,
      coversUntilDate: _u,
      currentPriceInCents: _c,
      priceChanged: _p,
      ...bare
    } = RENEWAL_CHARGE;
    void [_k, _s, _e, _f, _u, _c, _p];
    http.get.mockResolvedValue({ data: { data: { ...VIEW, live: bare } } });

    const out = await getRenewalCharge("store-1");

    expect(out?.live).toMatchObject({
      kind: "RENEWAL",
      coversPeriodStart: null,
      currentPriceInCents: null,
      priceChanged: false,
      stale: false,
    });
  });

  it("prévia sem o valor é recusada na fronteira", async () => {
    const { amountInCents: _omit, ...withoutAmount } = VIEW.preview;
    void _omit;
    http.get.mockResolvedValue({ data: { data: { ...VIEW, preview: withoutAmount } } });

    await expect(getRenewalCharge("store-1")).rejects.toThrow();
  });

  it("404 vira indisponível", async () => {
    http.get.mockRejectedValueOnce(apiError(404, { message: "Cannot GET /v1/admin/…" }));
    await expect(getRenewalCharge("store-1")).resolves.toBeNull();
  });

  it("gerar manda corpo vazio: sem valor, sem loja no corpo", async () => {
    http.post.mockResolvedValue({ data: { data: { charge: RENEWAL_CHARGE } } });

    const out = await openRenewalCharge("store-1");

    expect(http.post).toHaveBeenCalledWith("/store-1/renewal-charge", {});
    expect(out.reused).toBe(false);
    expect(out.replacedChargeId).toBeNull();
    expect(out.charge.amountInCents).toBe(19900);
  });

  it("gerar de novo manda só { regenerate: true }", async () => {
    http.post.mockResolvedValue({
      data: { data: { charge: RENEWAL_CHARGE, reused: false, replacedChargeId: "r-1" } },
    });

    const out = await openRenewalCharge("store-1", { regenerate: true });

    expect(http.post).toHaveBeenCalledWith("/store-1/renewal-charge", { regenerate: true });
    expect(out.replacedChargeId).toBe("r-1");
  });
});

describe("Pix da renovação de loja com cartão", () => {
  it("lê o bloqueio CARD_ACTIVE e a cobrança paga no cartão; sem `method`, continua ausente", async () => {
    const charge = {
      id: "r-1",
      planCode: "ENTERPRISE",
      amountInCents: 29900,
      status: "PAID",
      displayStatus: "PAID",
      expiresAt: "2027-01-23T02:59:59.999Z",
      createdAt: "2026-12-21T15:20:00.000Z",
    };
    const blocked = {
      code: "CARD_ACTIVE",
      message:
        "Esta empresa paga a mensalidade no cartão. Para trocar para Pix, desligue o cartão antes.",
    };
    http.get.mockResolvedValue({
      data: {
        data: { preview: null, blocked, live: null, recent: [{ ...charge, method: "CARD" }, charge] },
      },
    });

    const out = await getRenewalCharge("store-1");

    expect(out?.blocked).toEqual(blocked);
    expect(out?.recent.map((item) => item.method)).toEqual(["CARD", undefined]);
  });
});
