import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post }),
}));

import {
  adjustSettlement,
  getCancellationPreview,
  markSettlementPaidExternally,
  parseCancellationSettlement,
  retrySettlementPayout,
} from "./cancellation-settlement-api";

function apiError(status: number, data: unknown) {
  return new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data,
  });
}

const preview = {
  tier: "SHORT_NOTICE",
  minNoticeHours: 3,
  startsAt: "2026-11-28T20:00:00-03:00",
  freeUntil: "2026-11-28T17:00:00-03:00",
  minutesToStart: 95,
  paid: true,
  method: "PIX",
  planCode: "FREE",
  freelancerReceivesInCents: 5000,
  refundToContractorInCents: 6485,
  appRetainsInCents: 1000,
  waivedInCents: null,
  chargedOnInvoiceInCents: null,
  breakdown: { paymentInCents: 12485, netInCents: 10000, feeInCents: 2000, paymentCostInCents: 185, insuranceInCents: 300 },
  ruleApplies: true,
  texts: { title: "Cancelamento em cima da hora", body: "..." },
};

describe("cancellation-settlement-api", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it("prévia: valida a resposta e chama a rota do suporte", async () => {
    get.mockResolvedValue({ data: { data: preview } });
    const p = await getCancellationPreview("vac 1");
    expect(get).toHaveBeenCalledWith("/vacancies/vac%201/cancellation-preview");
    expect(p?.freelancerReceivesInCents).toBe(5000);
    expect(p?.waivedInCents).toBeNull();
  });

  it("ruleApplies: a API antiga (sem o campo) vale como true; false vem como false", async () => {
    const { ruleApplies: _omit, ...old } = preview;
    void _omit;
    get.mockResolvedValue({ data: { data: old } });
    expect((await getCancellationPreview("v"))?.ruleApplies).toBe(true);
    get.mockResolvedValue({ data: { data: { ...preview, ruleApplies: false } } });
    expect((await getCancellationPreview("v"))?.ruleApplies).toBe(false);
  });

  it("chave desligada (404 FEATURE_DISABLED): a prévia é null, sem erro", async () => {
    get.mockRejectedValue(apiError(404, { error: { code: "FEATURE_DISABLED", message: "x" } }));
    await expect(getCancellationPreview("v")).resolves.toBeNull();
  });

  it("outro 404 (vaga não existe) continua erro", async () => {
    get.mockRejectedValue(apiError(404, { error: { code: "NOT_FOUND", message: "x" } }));
    await expect(getCancellationPreview("v")).rejects.toBeTruthy();
  });

  it("acerto malformado vira null (sem painel) e ausente também", () => {
    expect(parseCancellationSettlement(undefined)).toBeNull();
    expect(parseCancellationSettlement(null)).toBeNull();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseCancellationSettlement({ id: 1 })).toBeNull();
  });

  it("ações mandam motivo, valor em centavos e a chave do pedido", async () => {
    post.mockResolvedValue({ data: { data: { outcome: "SENT", adjustmentId: "a1", alreadyDone: false } } });
    await retrySettlementPayout("s1", "falhou");
    expect(post).toHaveBeenLastCalledWith("/cancellation-settlements/s1/retry", { reason: "falhou" });
    await markSettlementPaidExternally("s1", "pago à mão");
    expect(post).toHaveBeenLastCalledWith("/cancellation-settlements/s1/paid-externally", { reason: "pago à mão" });
    await adjustSettlement("s1", { reason: "trabalhou mais", freelancerDeltaInCents: 1000, requestId: "r1" });
    expect(post).toHaveBeenLastCalledWith("/cancellation-settlements/s1/adjust", {
      reason: "trabalhou mais",
      freelancerDeltaInCents: 1000,
      requestId: "r1",
    });
  });
});
