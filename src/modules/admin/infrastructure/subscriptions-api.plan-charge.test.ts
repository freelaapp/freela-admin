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
  cancelPlanCharge,
  extendPeriod,
  grantCourtesy,
  listActivePlanPrices,
  listPlanCharges,
  openPlanCharge,
} from "./subscriptions-api";

/** O exemplo de `AdminPlanCharge` do contrato da API (docs/api-contracts.md), literal. */
const example = {
  id: "ch-1",
  planCode: "VIP",
  amountInCents: 6990,
  status: "PENDING",
  displayStatus: "AWAITING_PAYMENT",
  brCode: "00020126…",
  qrCodeImage: "https://api.woovi.com/qr/ch-1.png",
  paymentLinkUrl: "https://woovi.com/pay/ch-1",
  expiresAt: "2026-12-21T17:32:00.000Z",
  paidAt: null,
  createdAt: "2026-12-20T17:32:00.000Z",
  createdByAdminEmail: "fulano@freela.com",
  cancelledAt: null,
  cancelledByAdminEmail: null,
};

beforeEach(() => vi.clearAllMocks());

describe("gerar o Pix da troca de plano", () => {
  it("manda só { planCode } para a loja da URL e devolve a cobrança e o reaproveitamento", async () => {
    http.post.mockResolvedValue({ data: { data: { charge: example, reused: true } } });

    const out = await openPlanCharge("store-1", "VIP");

    expect(http.post).toHaveBeenCalledTimes(1);
    // A API recusa campo a mais: nem valor, nem loja no corpo.
    expect(http.post).toHaveBeenCalledWith("/store-1/plan-charge", { planCode: "VIP" });
    expect(out.reused).toBe(true);
    expect(out.charge).toEqual(example);
  });

  it("aceita campo a mais e `reused` ausente", async () => {
    http.post.mockResolvedValue({ data: { data: { charge: { ...example, novo: 1 } } } });

    const out = await openPlanCharge("store-1", "VIP");

    expect(out.reused).toBe(false);
    expect(out.charge.id).toBe("ch-1");
    expect(out.charge).not.toHaveProperty("novo");
  });

  it("resposta sem o valor da cobrança é recusada na fronteira", async () => {
    const withoutAmount: Record<string, unknown> = { ...example };
    delete withoutAmount.amountInCents;
    http.post.mockResolvedValue({ data: { data: { charge: withoutAmount, reused: false } } });

    await expect(openPlanCharge("store-1", "VIP")).rejects.toThrow();
  });
});

describe("listar o Pix da troca de plano", () => {
  it("lê o pagável agora e os últimos", async () => {
    const paid = {
      ...example,
      id: "ch-0",
      status: "PAID",
      displayStatus: "PAID",
      paidAt: "2026-12-19T12:00:00.000Z",
    };
    http.get.mockResolvedValue({ data: { data: { live: example, recent: [example, paid] } } });

    const out = await listPlanCharges("store-1");

    expect(http.get).toHaveBeenCalledWith("/store-1/plan-charges");
    expect(out.live?.id).toBe("ch-1");
    expect(out.recent.map((charge) => charge.displayStatus)).toEqual(["AWAITING_PAYMENT", "PAID"]);
  });

  it("sem Pix em aberto: `live` nulo; lista ausente vira vazia", async () => {
    http.get.mockResolvedValue({ data: { data: { live: null } } });

    expect(await listPlanCharges("store-1")).toEqual({ live: null, recent: [] });
  });

  it("cobrança paga, vencida ou cancelada vem sem código, imagem e link: nulos", async () => {
    const cancelled = {
      id: "ch-2",
      planCode: "VIP",
      amountInCents: 6990,
      status: "CANCELLED",
      displayStatus: "CANCELLED",
      expiresAt: "2026-12-21T17:32:00.000Z",
      createdAt: "2026-12-20T17:32:00.000Z",
      cancelledAt: "2026-12-20T18:00:00.000Z",
      cancelledByAdminEmail: "system:direct-assign",
    };
    http.get.mockResolvedValue({ data: { data: { live: null, recent: [cancelled] } } });

    const [charge] = (await listPlanCharges("store-1")).recent;

    expect(charge.brCode).toBeNull();
    expect(charge.qrCodeImage).toBeNull();
    expect(charge.paymentLinkUrl).toBeNull();
    expect(charge.paidAt).toBeNull();
    expect(charge.createdByAdminEmail).toBeNull();
    expect(charge.cancelledByAdminEmail).toBe("system:direct-assign");
  });

  it("situação que a tela não conhece passa (vira texto cru na tela)", async () => {
    http.get.mockResolvedValue({
      data: { data: { live: null, recent: [{ ...example, displayStatus: "REFUNDED" }] } },
    });

    expect((await listPlanCharges("store-1")).recent[0].displayStatus).toBe("REFUNDED");
  });

  it("resposta fora do formato é recusada", async () => {
    http.get.mockResolvedValue({ data: { data: null } });
    await expect(listPlanCharges("store-1")).rejects.toThrow();
  });
});

describe("cancelar o Pix da troca de plano", () => {
  it("não manda corpo: a loja e a cobrança vão na URL", async () => {
    const cancelled = { ...example, status: "CANCELLED", displayStatus: "CANCELLED", brCode: null };
    http.delete.mockResolvedValue({ data: { data: { charge: cancelled } } });

    const out = await cancelPlanCharge("store-1", "ch-1");

    expect(http.delete).toHaveBeenCalledTimes(1);
    expect(http.delete.mock.calls[0]).toEqual(["/store-1/plan-charge/ch-1"]);
    expect(out.displayStatus).toBe("CANCELLED");
  });
});

describe("trocar direto e cortesia: quantos Pix em aberto foram cancelados junto", () => {
  it("trocar direto continua mandando { planCode, immediate: true } e lê o número", async () => {
    http.patch.mockResolvedValue({
      data: { data: { planCode: "ENTERPRISE", effective: "IMMEDIATE", cancelledPendingCharges: 1 } },
    });

    const out = await assignPlan("store-1", "ENTERPRISE");

    expect(http.patch).toHaveBeenCalledWith("/store-1", { planCode: "ENTERPRISE", immediate: true });
    // API sem o número do Pix da renovação (R14): zero; sem o do cartão: false.
    expect(out).toEqual({ cancelledPendingCharges: 1, cancelledRenewalCharges: 0, cardStopped: false });
  });

  it("API anterior (sem o campo) ou resposta vazia: zero, sem erro; a troca já foi feita", async () => {
    http.patch.mockResolvedValue({ data: { data: { planCode: "VIP" } } });
    expect(await assignPlan("store-1", "VIP")).toEqual({
      cancelledPendingCharges: 0,
      cancelledRenewalCharges: 0,
      cardStopped: false,
    });

    http.patch.mockResolvedValue({ data: {} });
    expect(await assignPlan("store-1", "VIP")).toEqual({
      cancelledPendingCharges: 0,
      cancelledRenewalCharges: 0,
      cardStopped: false,
    });
  });

  it("cortesia manda o corpo como recebeu e lê o número", async () => {
    http.post.mockResolvedValue({ data: { data: { id: "sub-1", cancelledPendingCharges: 2 } } });

    const out = await grantCourtesy("store-1", { months: 1 });

    expect(http.post).toHaveBeenCalledWith("/store-1/courtesy", { months: 1 });
    expect(out).toEqual({
      cancelledPendingCharges: 2,
      cancelledRenewalCharges: 0,
      cardStopped: false,
      courtesyStartsAt: null,
    });
  });

  it("API de 21/12: lê também o Pix da renovação cancelado e o início da cortesia", async () => {
    http.patch.mockResolvedValue({
      data: { data: { planCode: "VIP", cancelledPendingCharges: 0, cancelledRenewalCharges: 1 } },
    });
    expect(await assignPlan("store-1", "VIP")).toEqual({
      cancelledPendingCharges: 0,
      cancelledRenewalCharges: 1,
      cardStopped: false,
    });

    http.post.mockResolvedValue({
      data: {
        data: {
          id: "sub-1",
          cancelledPendingCharges: 0,
          cancelledRenewalCharges: 1,
          courtesyStartsAt: "2027-02-20T02:59:59.999Z",
        },
      },
    });
    expect(await grantCourtesy("store-1", { months: 1 })).toEqual({
      cancelledPendingCharges: 0,
      cancelledRenewalCharges: 1,
      cardStopped: false,
      courtesyStartsAt: "2027-02-20T02:59:59.999Z",
    });
  });

  it("estender manda só { days, note } e lê o Pix da renovação cancelado; sem o campo, zero", async () => {
    http.post.mockResolvedValue({ data: { data: { id: "sub-1", cancelledRenewalCharges: 1 } } });
    expect(await extendPeriod("store-1", { days: 2 })).toEqual({
      cancelledRenewalCharges: 1,
      cardStopped: false,
    });
    expect(http.post).toHaveBeenCalledWith("/store-1/extend", { days: 2 });

    http.post.mockResolvedValue({ data: { data: { id: "sub-1" } } });
    expect(await extendPeriod("store-1", { days: 2 })).toEqual({
      cancelledRenewalCharges: 0,
      cardStopped: false,
    });
  });

  it("API da junção: Pix da renovação cancelado e cartão desligado na mesma resposta", async () => {
    const both = { cancelledRenewalCharges: 1, cardStopped: true };
    http.patch.mockResolvedValue({ data: { data: { cancelledPendingCharges: 0, ...both } } });
    expect(await assignPlan("store-1", "VIP")).toEqual({ cancelledPendingCharges: 0, ...both });

    http.post.mockResolvedValue({ data: { data: { id: "sub-1", ...both } } });
    expect(await grantCourtesy("store-1", { months: 1 })).toMatchObject(both);
    expect(await extendPeriod("store-1", { days: 2 })).toEqual(both);
  });

  it("um número estranho não zera o outro", async () => {
    http.patch.mockResolvedValue({
      data: { data: { cancelledPendingCharges: "x", cancelledRenewalCharges: 1 } },
    });
    expect(await assignPlan("store-1", "VIP")).toEqual({
      cancelledPendingCharges: 0,
      cancelledRenewalCharges: 1,
      cardStopped: false,
    });
  });
});

describe("planos ativos com o preço", () => {
  it("lê o código e a mensalidade; ignora plano inativo e código que o painel não conhece", async () => {
    http.get.mockResolvedValue({
      data: {
        data: [
          { code: "FREE", name: "Grátis", monthlyPriceInCents: 0, serviceFeePercent: 20 },
          { code: "VIP", name: "Vip", monthlyPriceInCents: 6990 },
          { code: "BASIC", name: "Básico", monthlyPriceInCents: 4990, isActive: false },
          { code: "GOLD", name: "Ouro", monthlyPriceInCents: 99900 },
          { code: "ENTERPRISE", name: "Premium", monthlyPriceInCents: 29900 },
        ],
      },
    });

    expect(await listActivePlanPrices()).toEqual([
      { code: "FREE", monthlyPriceInCents: 0 },
      { code: "VIP", monthlyPriceInCents: 6990 },
      { code: "ENTERPRISE", monthlyPriceInCents: 29900 },
    ]);
  });

  it("plano sem preço derruba a leitura: sem preço, sem botão de Pix", async () => {
    http.get.mockResolvedValue({ data: { data: [{ code: "VIP", name: "Vip" }] } });
    await expect(listActivePlanPrices()).rejects.toThrow();
  });
});
