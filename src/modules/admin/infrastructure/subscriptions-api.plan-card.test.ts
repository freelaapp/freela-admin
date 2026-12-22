import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => http,
}));

import {
  assignPlan,
  extendPeriod,
  getPlanCard,
  grantCourtesy,
  listPlanCharges,
  openPlanCardLink,
  stopPlanCard,
} from "./subscriptions-api";

/** O `AdminCardView` do contrato (seção 4.5.2 do desenho do cartão), literal. */
const ACTIVE = {
  id: "card-1",
  status: "ACTIVE",
  purpose: "RENEWAL",
  planCode: "VIP",
  amountInCents: 6990,
  brand: "VISA",
  last4: "1234",
  asaasSubscriptionId: "sub_1",
  asaasCustomerId: "cus_1",
  asaasCheckoutId: "chk_1",
  checkoutUrl: null,
  checkoutExpiresAt: "2026-12-22T17:32:00.000Z",
  firstChargeOn: "2027-01-21",
  createdBy: "admin@freela.com",
  createdAt: "2026-12-21T17:32:00.000Z",
  linkedAt: "2026-12-21T17:40:00.000Z",
  stoppedAt: null,
  stopReason: null,
  stoppedBy: null,
  stopAttempts: 0,
};

const EVENT = {
  at: "2026-12-21T17:40:00.000Z",
  kind: "PAYMENT_PAID",
  asaasEvent: "PAYMENT_CONFIRMED",
  note: "Mensalidade de janeiro paga.",
  actor: "system:asaas",
};

beforeEach(() => vi.clearAllMocks());

describe("ler o cartão da loja", () => {
  it("lê o cartão, a próxima cobrança, os eventos e os cartões anteriores", async () => {
    const old = { ...ACTIVE, id: "card-0", status: "STOPPED", stopReason: "CARD_REFUSED" };
    http.get.mockResolvedValue({
      data: {
        data: {
          available: true,
          current: ACTIVE,
          nextChargeAt: "2027-01-21T17:32:00.000Z",
          events: [EVENT],
          history: [old],
        },
      },
    });

    const out = await getPlanCard("store-1");

    expect(http.get).toHaveBeenCalledWith("/store-1/card");
    expect(out.available).toBe(true);
    expect(out.current).toEqual(ACTIVE);
    expect(out.nextChargeAt).toBe("2027-01-21T17:32:00.000Z");
    expect(out.events).toEqual([EVENT]);
    expect(out.history.map((card) => card.status)).toEqual(["STOPPED"]);
  });

  it("chave desligada e sem cartão: `current` nulo, listas vazias", async () => {
    http.get.mockResolvedValue({ data: { data: { available: false, current: null } } });

    expect(await getPlanCard("store-1")).toEqual({
      available: false,
      current: null,
      nextChargeAt: null,
      events: [],
      history: [],
    });
  });

  it("cartão só com o essencial: o resto vira nulo e as tentativas, zero", async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          available: true,
          current: { id: "card-1", status: "PENDING_SETUP", planCode: "VIP", amountInCents: 6990 },
        },
      },
    });

    const { current } = await getPlanCard("store-1");

    expect(current?.checkoutUrl).toBeNull();
    expect(current?.brand).toBeNull();
    expect(current?.firstChargeOn).toBeNull();
    expect(current?.stopAttempts).toBe(0);
  });

  it("situação, motivo e evento novos passam como texto; `available` ausente = não", async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          current: { ...ACTIVE, status: "PAUSED", stopReason: "NEW_REASON" },
          events: [{ ...EVENT, kind: "SOMETHING_NEW" }],
        },
      },
    });

    const out = await getPlanCard("store-1");

    expect(out.available).toBe(false);
    expect(out.current?.status).toBe("PAUSED");
    expect(out.events[0].kind).toBe("SOMETHING_NEW");
  });

  it("evento ou cartão anterior fora do formato sai da lista, sem derrubar a seção", async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          available: true,
          current: null,
          events: [EVENT, { kind: "SEM_DATA" }, null],
          history: [{ id: "card-0" }, { ...ACTIVE, id: "card-9", status: "EXPIRED" }],
        },
      },
    });

    const out = await getPlanCard("store-1");

    expect(out.events).toEqual([EVENT]);
    expect(out.history.map((card) => card.id)).toEqual(["card-9"]);
  });

  it("cartão atual sem o valor é recusado na fronteira", async () => {
    const withoutAmount: Record<string, unknown> = { ...ACTIVE };
    delete withoutAmount.amountInCents;
    http.get.mockResolvedValue({ data: { data: { available: true, current: withoutAmount } } });

    await expect(getPlanCard("store-1")).rejects.toThrow();
  });
});

describe("gerar o link do cartão", () => {
  it("manda só { planCode } para a loja da URL e devolve o link e o reaproveitamento", async () => {
    const pending = { ...ACTIVE, status: "PENDING_SETUP", checkoutUrl: "https://asaas.com/c/1" };
    http.post.mockResolvedValue({
      data: {
        data: {
          card: pending,
          checkoutUrl: "https://asaas.com/c/1",
          expiresAt: "2026-12-22T17:32:00.000Z",
          reused: true,
        },
      },
    });

    const out = await openPlanCardLink("store-1", "VIP");

    expect(http.post).toHaveBeenCalledTimes(1);
    // A API recusa campo a mais: nem valor, nem loja no corpo.
    expect(http.post).toHaveBeenCalledWith("/store-1/card-link", { planCode: "VIP" });
    expect(out.reused).toBe(true);
    expect(out.checkoutUrl).toBe("https://asaas.com/c/1");
    expect(out.card.status).toBe("PENDING_SETUP");
  });

  it("`reused` ausente = falso", async () => {
    http.post.mockResolvedValue({ data: { data: { card: ACTIVE, checkoutUrl: "https://asaas.com/c/1" } } });

    expect((await openPlanCardLink("store-1", "ENTERPRISE")).reused).toBe(false);
  });
});

describe("desligar o cartão", () => {
  it("não manda corpo: a loja vai na URL", async () => {
    http.delete.mockResolvedValue({
      data: { data: { card: { ...ACTIVE, status: "STOPPING", stopReason: "ADMIN_REQUEST" } } },
    });

    const out = await stopPlanCard("store-1");

    expect(http.delete).toHaveBeenCalledTimes(1);
    expect(http.delete.mock.calls[0]).toEqual(["/store-1/card"]);
    expect(out.status).toBe("STOPPING");
  });
});

describe("trocar, cortesia e estender: a API diz se o cartão foi desligado", () => {
  it("lê `cardStopped` nas três respostas", async () => {
    http.patch.mockResolvedValue({ data: { data: { cancelledPendingCharges: 0, cardStopped: true } } });
    expect(await assignPlan("store-1", "VIP")).toEqual({
      cancelledPendingCharges: 0,
      cancelledRenewalCharges: 0,
      cardStopped: true,
    });

    http.post.mockResolvedValue({ data: { data: { id: "sub-1", cardStopped: true } } });
    expect(await grantCourtesy("store-1", { months: 1 })).toEqual({
      cancelledPendingCharges: 0,
      cancelledRenewalCharges: 0,
      cardStopped: true,
      courtesyStartsAt: null,
    });

    http.post.mockResolvedValue({ data: { data: { id: "sub-1", cardStopped: true } } });
    expect(await extendPeriod("store-1", { days: 30 })).toEqual({
      cancelledRenewalCharges: 0,
      cardStopped: true,
    });
    expect(http.post).toHaveBeenLastCalledWith("/store-1/extend", { days: 30 });
  });

  it("API anterior, sem o campo: falso, sem erro", async () => {
    http.post.mockResolvedValue({ data: { data: { id: "sub-1" } } });
    expect(await extendPeriod("store-1", { days: 30 })).toEqual({
      cancelledRenewalCharges: 0,
      cardStopped: false,
    });

    http.post.mockResolvedValue({ data: {} });
    expect(await extendPeriod("store-1", { days: 30 })).toEqual({
      cancelledRenewalCharges: 0,
      cardStopped: false,
    });
  });
});

describe("cobranças de troca com os campos do cartão", () => {
  const pix = {
    id: "ch-1",
    planCode: "VIP",
    amountInCents: 6990,
    status: "PAID",
    displayStatus: "PAID",
    expiresAt: "2026-12-21T17:32:00.000Z",
    paidAt: "2026-12-20T17:40:00.000Z",
    createdAt: "2026-12-20T17:32:00.000Z",
  };

  it("lê o meio de pagamento, a bandeira, o final, a contestação e o estorno", async () => {
    const card = {
      ...pix,
      id: "ch-2",
      method: "CARD",
      cardBrand: "VISA",
      cardLast4: "1234",
      chargebackStatus: "REQUESTED",
      refundedAt: "2026-12-21T10:00:00.000Z",
    };
    http.get.mockResolvedValue({ data: { data: { live: null, recent: [card] } } });

    const [charge] = (await listPlanCharges("store-1")).recent;

    expect(charge).toMatchObject({
      method: "CARD",
      cardBrand: "VISA",
      cardLast4: "1234",
      chargebackStatus: "REQUESTED",
      refundedAt: "2026-12-21T10:00:00.000Z",
    });
  });

  it("resposta sem os campos novos não quebra: eles ficam ausentes", async () => {
    http.get.mockResolvedValue({ data: { data: { live: null, recent: [pix] } } });

    const [charge] = (await listPlanCharges("store-1")).recent;

    expect(charge).not.toHaveProperty("method");
    expect(charge).not.toHaveProperty("cardBrand");
    expect(charge.displayStatus).toBe("PAID");
  });
});
