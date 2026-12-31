import { describe, expect, it } from "vitest";

import type { ActivePlanPrice, AdminPlanCharge } from "../infrastructure/subscriptions-api";
import {
  findNewlyPaidCharge,
  httpsUrlOrNull,
  pixPlanOptions,
  planChargeCancelledBy,
  planChargeErrorMessage,
  planChargeOrigin,
  planChargePlanLabel,
  planChargeStatus,
} from "./plan-charge";

/** Tabela de planos de 22/10/2026: Grátis R$ 0, Vip R$ 69,90, Premium R$ 299,00. */
const PRICES: ActivePlanPrice[] = [
  { code: "ENTERPRISE", monthlyPriceInCents: 29900 },
  { code: "FREE", monthlyPriceInCents: 0 },
  { code: "VIP", monthlyPriceInCents: 6990 },
];

const charge = (over: Partial<AdminPlanCharge>): AdminPlanCharge => ({
  id: "ch-1",
  planCode: "VIP",
  amountInCents: 6990,
  status: "PENDING",
  displayStatus: "AWAITING_PAYMENT",
  brCode: "00020126",
  qrCodeImage: "https://api.woovi.com/qr/ch-1.png",
  paymentLinkUrl: "https://woovi.com/pay/ch-1",
  expiresAt: "2026-12-21T17:32:00.000Z",
  paidAt: null,
  createdAt: "2026-12-20T17:32:00.000Z",
  createdByAdminEmail: "fulano@freela.com",
  cancelledAt: null,
  cancelledByAdminEmail: null,
  ...over,
});

describe("pixPlanOptions — planos que o admin pode cobrar por Pix", () => {
  it("loja no Grátis: Vip e Premium, do mais barato para o mais caro, com o valor no rótulo", () => {
    expect(pixPlanOptions(PRICES, 0)).toEqual([
      { value: "VIP", label: "Vip · R$ 69,90/mês", priceInCents: 6990 },
      { value: "ENTERPRISE", label: "Premium · R$ 299,00/mês", priceInCents: 29900 },
    ]);
  });

  it("loja no Vip: só o Premium (o Pix é só para subir de plano)", () => {
    expect(pixPlanOptions(PRICES, 6990).map((option) => option.value)).toEqual(["ENTERPRISE"]);
  });

  it("loja no plano mais caro: nenhum", () => {
    expect(pixPlanOptions(PRICES, 29900)).toEqual([]);
  });

  it("loja no Básico inativo (R$ 49,90): compara por preço, então Vip e Premium entram", () => {
    expect(pixPlanOptions(PRICES, 4990).map((option) => option.value)).toEqual([
      "VIP",
      "ENTERPRISE",
    ]);
  });

  it("plano de preço zero nunca entra, mesmo com o atual abaixo de zero", () => {
    expect(pixPlanOptions(PRICES, -1).map((option) => option.value)).toEqual([
      "VIP",
      "ENTERPRISE",
    ]);
  });

  it("sem a lista de preços (carregando ou erro): nenhum plano; sem preço, sem botão", () => {
    expect(pixPlanOptions(undefined, 0)).toEqual([]);
    expect(pixPlanOptions(null, 0)).toEqual([]);
  });

  it("não muda a ordem da lista recebida", () => {
    const before = PRICES.map((plan) => plan.code);
    pixPlanOptions(PRICES, 0);
    expect(PRICES.map((plan) => plan.code)).toEqual(before);
  });
});

describe("planChargeStatus — situação do Pix", () => {
  it("Pendente, Pago, Vencido e Cancelado", () => {
    expect(planChargeStatus("AWAITING_PAYMENT")).toEqual({ label: "Pendente", variant: "warning" });
    expect(planChargeStatus("PAID")).toEqual({ label: "Pago", variant: "success" });
    expect(planChargeStatus("EXPIRED")).toEqual({ label: "Vencido", variant: "muted" });
    expect(planChargeStatus("CANCELLED")).toEqual({ label: "Cancelado", variant: "outline" });
  });

  it("pago depois de cancelado não vira Pago nem Cancelado: sai em vermelho", () => {
    expect(planChargeStatus("PAID_NOT_APPLIED")).toEqual({
      label: "Pago sem trocar o plano",
      variant: "destructive",
    });
  });

  it("situação que a tela não conhece sai como veio, sem derrubar nada", () => {
    expect(planChargeStatus("REFUNDED")).toEqual({ label: "REFUNDED", variant: "outline" });
    expect(planChargeStatus("constructor")).toEqual({ label: "constructor", variant: "outline" });
  });
});

describe("planChargePlanLabel", () => {
  it("usa o rótulo do painel; código desconhecido sai como veio", () => {
    expect(planChargePlanLabel("ENTERPRISE")).toBe("Premium");
    expect(planChargePlanLabel("GOLD")).toBe("GOLD");
  });
});

describe("findNewlyPaidCharge — só o pago comemora", () => {
  it("acha a cobrança que a tela viu pendente e agora está paga", () => {
    const paid = charge({ status: "PAID", displayStatus: "PAID", paidAt: "2026-12-20T17:40:00.000Z" });
    expect(findNewlyPaidCharge([paid], new Set(["ch-1"]))).toBe(paid);
  });

  it("cobrança paga que a tela nunca viu pendente (já estava paga ao abrir): nada", () => {
    const paid = charge({ status: "PAID", displayStatus: "PAID" });
    expect(findNewlyPaidCharge([paid], new Set())).toBeNull();
  });

  it("cobrança que sumiu por cancelamento, vencimento ou pagamento não aplicado: nada", () => {
    const watched = new Set(["ch-1"]);
    for (const displayStatus of ["CANCELLED", "EXPIRED", "PAID_NOT_APPLIED"]) {
      expect(findNewlyPaidCharge([charge({ displayStatus })], watched)).toBeNull();
    }
    expect(findNewlyPaidCharge([], watched)).toBeNull();
  });
});

describe("quem gerou e quem cancelou", () => {
  it("gerado pelo painel mostra o admin; sem admin, foi a própria empresa", () => {
    expect(planChargeOrigin(charge({}))).toBe("gerado por fulano@freela.com");
    expect(planChargeOrigin(charge({ createdByAdminEmail: null }))).toBe(
      "aberto pela empresa (site ou app)",
    );
  });

  it("cancelado por um admin mostra o e-mail", () => {
    expect(planChargeCancelledBy("ana@freela.com")).toBe("por ana@freela.com");
  });

  it("marcas de sistema viram o motivo", () => {
    expect(planChargeCancelledBy("system:direct-assign")).toBe("porque o plano foi trocado direto");
    expect(planChargeCancelledBy("system:courtesy")).toBe("porque a empresa ganhou cortesia");
    expect(planChargeCancelledBy("system:replaced")).toBe("porque outro Pix foi gerado");
    expect(planChargeCancelledBy("system:provider-failed")).toBe(
      "porque o Pix não chegou a ser gerado",
    );
  });

  it("Pix da renovação de um ciclo que mudou (R14) e sobra de um Pix de troca pago", () => {
    expect(planChargeCancelledBy("system:cycle-moved")).toBe(
      "porque o ciclo ou o plano da empresa mudou",
    );
    expect(planChargeCancelledBy("system:upgrade-paid")).toBe(
      "porque outro Pix de troca de plano foi pago",
    );
  });

  it("sem marca (cancelada pelo caminho do site) ou marca desconhecida: sem texto", () => {
    expect(planChargeCancelledBy(null)).toBeNull();
    expect(planChargeCancelledBy("system:novo-motivo")).toBeNull();
  });
});

describe("planChargeErrorMessage", () => {
  const coded = (code: string, status = 422) => ({ status, code, message: "texto da API" });
  const FALLBACK = "Não foi possível gerar o Pix.";

  it("códigos da rota ganham texto próprio", () => {
    expect(planChargeErrorMessage(coded("UNDER_COURTESY"), "x")).toMatch(/Encerre a cortesia/);
    expect(planChargeErrorMessage(coded("NOT_AN_UPGRADE"), "x")).toMatch(/só para subir de plano/);
    expect(planChargeErrorMessage(coded("PLAN_NOT_PAYABLE"), "x")).toMatch(/plano ativo e pago/);
    expect(planChargeErrorMessage(coded("CHECKOUT_UNAVAILABLE"), "x")).toMatch(/fora do ar/);
    expect(planChargeErrorMessage(coded("CHARGE_REPLACED", 409), "x")).toMatch(/gere de novo/);
    expect(planChargeErrorMessage(coded("CHARGE_NOT_PENDING", 409), "x")).toMatch(/já foi pago/);
  });

  it("404 da própria rota (loja sem assinatura, cobrança que não existe): o texto da API", () => {
    expect(
      planChargeErrorMessage(
        { status: 404, code: "NOT_FOUND", message: "Nenhuma assinatura encontrada para esta loja." },
        FALLBACK,
      ),
    ).toBe("Nenhuma assinatura encontrada para esta loja.");
  });

  it("rota que a API ainda não tem (404 'Cannot POST …'): o texto simples, nunca o cru", () => {
    expect(
      planChargeErrorMessage(
        { status: 404, code: "NOT_FOUND", message: "Cannot POST /v1/admin/subscriptions/x/plan-charge" },
        FALLBACK,
      ),
    ).toBe(FALLBACK);
    expect(planChargeErrorMessage({ status: 404, code: null, message: null }, FALLBACK)).toBe(FALLBACK);
  });

  it("falha técnica (Woovi fora, erro de rede): o texto simples", () => {
    expect(
      planChargeErrorMessage({ status: 502, code: null, message: "OpenPix timeout" }, FALLBACK),
    ).toBe(FALLBACK);
    expect(
      planChargeErrorMessage({ status: 422, code: "PROVIDER_ERROR", message: "técnico" }, FALLBACK),
    ).toBe(FALLBACK);
    expect(planChargeErrorMessage({ status: null, code: null, message: null }, FALLBACK)).toBe(FALLBACK);
  });
});

describe("httpsUrlOrNull — só endereço https vira imagem ou link", () => {
  it("aceita https e recusa o resto", () => {
    expect(httpsUrlOrNull("https://api.woovi.com/qr/1.png")).toBe("https://api.woovi.com/qr/1.png");
    expect(httpsUrlOrNull("http://api.woovi.com/qr/1.png")).toBeNull();
    expect(httpsUrlOrNull("javascript:alert(1)")).toBeNull();
    expect(httpsUrlOrNull("não é endereço")).toBeNull();
    expect(httpsUrlOrNull(null)).toBeNull();
    expect(httpsUrlOrNull("")).toBeNull();
  });
});

describe("tabela nova no Pix de troca", () => {
  it("409 da tabela nova ganha texto próprio", () => {
    expect(planChargeErrorMessage({ status: 409, code: "NOT_AVAILABLE_FOR_TABLE", message: "x" }, "Erro.")).toBe(
      "Esta opção não vale para empresa da tabela nova.",
    );
    expect(planChargeErrorMessage({ status: 409, code: "PLAN_NOT_IN_TABLE", message: "x" }, "Erro.")).toBe(
      "Este plano não existe na tabela desta empresa.",
    );
  });
});
