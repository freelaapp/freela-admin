import { describe, expect, it } from "vitest";

import type { ActivePlanPrice } from "../infrastructure/subscriptions-api";
import { apiErrorOf } from "../infrastructure/api-error";
import { isCardCharge, planChargeCardLabel } from "./plan-charge";
import {
  cardLabel,
  cardLinkOptions,
  cardStopWarning,
  liveCardStatus,
  plainDateBr,
  planCardActor,
  planCardByActor,
  planCardErrorMessage,
  planCardEventLabel,
  planCardStatus,
  planCardStopReason,
  withCardStoppedNote,
} from "./plan-card";

/** Tabela de planos de 22/10/2026: Grátis R$ 0, Vip R$ 69,90, Premium R$ 299,00. */
const PRICES: ActivePlanPrice[] = [
  { code: "ENTERPRISE", monthlyPriceInCents: 29900 },
  { code: "FREE", monthlyPriceInCents: 0 },
  { code: "VIP", monthlyPriceInCents: 6990 },
];

describe("planCardStatus — situação do cartão", () => {
  it("as cinco situações do desenho", () => {
    expect(planCardStatus("PENDING_SETUP")).toEqual({ label: "Esperando o cadastro", variant: "warning" });
    expect(planCardStatus("ACTIVE")).toEqual({ label: "Ligado", variant: "success" });
    expect(planCardStatus("STOPPING")).toEqual({ label: "Desligando", variant: "warning" });
    expect(planCardStatus("STOPPED")).toEqual({ label: "Desligado", variant: "outline" });
    expect(planCardStatus("EXPIRED")).toEqual({ label: "Link vencido", variant: "muted" });
  });

  it("situação que a tela não conhece sai como veio", () => {
    expect(planCardStatus("PAUSED")).toEqual({ label: "PAUSED", variant: "outline" });
  });
});

describe("liveCardStatus — o que trocar, cortesia e estender desligariam", () => {
  it("ligado e link esperando o cadastro contam", () => {
    expect(liveCardStatus({ status: "ACTIVE" })).toBe("ACTIVE");
    expect(liveCardStatus({ status: "PENDING_SETUP" })).toBe("PENDING_SETUP");
  });

  it("desligando, desligado, vencido, sem cartão ou API sem o recurso: nada", () => {
    for (const status of ["STOPPING", "STOPPED", "EXPIRED", "PAUSED"]) {
      expect(liveCardStatus({ status })).toBeNull();
    }
    expect(liveCardStatus(null)).toBeNull();
    expect(liveCardStatus(undefined)).toBeNull();
  });

  it("o aviso: o do desenho para o cartão ligado; outro para o link", () => {
    expect(cardStopWarning("ACTIVE")).toBe(
      "Esta loja paga no cartão. Ao confirmar, o cartão é desligado e a loja volta ao Pix. Ela pode ligar de novo depois.",
    );
    expect(cardStopWarning("PENDING_SETUP")).toMatch(/link do cartão esperando o cadastro/);
  });

  it("complemento do aviso de sucesso só quando a API desligou", () => {
    expect(withCardStoppedNote("Plano alterado.", true)).toBe(
      "Plano alterado. O cartão foi desligado e a loja volta ao Pix.",
    );
    expect(withCardStoppedNote("Plano alterado.", false)).toBe("Plano alterado.");
  });
});

describe("cardLinkOptions — planos do link do cartão", () => {
  it("loja no Grátis: só subir, Vip e Premium, do mais barato para o mais caro", () => {
    expect(cardLinkOptions(PRICES, { code: "FREE", monthlyPriceInCents: 0 }, null)).toEqual([
      { value: "VIP", label: "Subir para Vip · R$ 69,90/mês", priceInCents: 6990, kind: "UPGRADE" },
      {
        value: "ENTERPRISE",
        label: "Subir para Premium · R$ 299,00/mês",
        priceInCents: 29900,
        kind: "UPGRADE",
      },
    ]);
  });

  it("com a taxa do cartão: o valor do link é o preço da loja mais a taxa", () => {
    const options = cardLinkOptions(
      PRICES,
      { code: "FREE", monthlyPriceInCents: 0 },
      null,
      [{ planCode: "ENTERPRISE", chargedPriceInCents: 19900 }],
      { percent: 2.99, fixedCents: 49 },
    );
    expect(options.map((option) => option.priceInCents)).toEqual([7248, 20544]);
    expect(options[1].label).toBe("Subir para Premium · R$ 205,44/mês");
  });

  it("loja no Vip: primeiro ligar no plano atual, depois subir para o Premium", () => {
    expect(cardLinkOptions(PRICES, { code: "VIP", monthlyPriceInCents: 6990 }, null)).toEqual([
      { value: "VIP", label: "Plano atual: Vip · R$ 69,90/mês", priceInCents: 6990, kind: "TURN_ON" },
      {
        value: "ENTERPRISE",
        label: "Subir para Premium · R$ 299,00/mês",
        priceInCents: 29900,
        kind: "UPGRADE",
      },
    ]);
  });

  it("cartão já ligado no plano atual: ligar de novo sai, subir fica", () => {
    const options = cardLinkOptions(PRICES, { code: "VIP", monthlyPriceInCents: 6990 }, "VIP");
    expect(options.map((option) => option.value)).toEqual(["ENTERPRISE"]);
  });

  it("loja no Premium com cartão ligado: nenhum", () => {
    expect(
      cardLinkOptions(PRICES, { code: "ENTERPRISE", monthlyPriceInCents: 29900 }, "ENTERPRISE"),
    ).toEqual([]);
  });

  it("plano atual inativo (Básico, fora da tabela): não dá para ligar nele, só subir", () => {
    const options = cardLinkOptions(PRICES, { code: "BASIC", monthlyPriceInCents: 4990 }, null);
    expect(options.map((option) => [option.value, option.kind])).toEqual([
      ["VIP", "UPGRADE"],
      ["ENTERPRISE", "UPGRADE"],
    ]);
  });

  it("preço combinado: muda só o valor; os planos e a ordem seguem a tabela", () => {
    const options = cardLinkOptions(PRICES, { code: "VIP", monthlyPriceInCents: 6990 }, null, [
      { planCode: "ENTERPRISE", chargedPriceInCents: 4990 },
    ]);
    expect(options).toEqual([
      { value: "VIP", label: "Plano atual: Vip · R$ 69,90/mês", priceInCents: 6990, kind: "TURN_ON" },
      {
        value: "ENTERPRISE",
        label: "Subir para Premium · R$ 49,90/mês",
        priceInCents: 4990,
        kind: "UPGRADE",
      },
    ]);
  });

  it("sem a lista de preços (carregando ou erro): nenhum; sem preço, sem botão", () => {
    expect(cardLinkOptions(undefined, { code: "VIP", monthlyPriceInCents: 6990 }, null)).toEqual([]);
    expect(cardLinkOptions(null, { code: "VIP", monthlyPriceInCents: 6990 }, null)).toEqual([]);
  });
});

describe("textos do cartão", () => {
  it("bandeira e final", () => {
    expect(cardLabel("VISA", "1234")).toBe("Visa final 1234");
    expect(cardLabel("MASTERCARD", null)).toBe("Mastercard");
    expect(cardLabel(null, "1234")).toBe("final 1234");
    expect(cardLabel(null, null)).toBeNull();
    expect(cardLabel("  ", "")).toBeNull();
  });

  it("cobrança no cartão no histórico do Pix", () => {
    expect(planChargeCardLabel({ method: "CARD", cardBrand: "VISA", cardLast4: "1234" })).toBe(
      "Cartão Visa final 1234",
    );
    expect(planChargeCardLabel({ method: "CARD", cardBrand: null, cardLast4: null })).toBe("Cartão");
    expect(planChargeCardLabel({ method: "PIX", cardBrand: null, cardLast4: null })).toBeNull();
    // API anterior: sem o campo, é Pix.
    expect(planChargeCardLabel({})).toBeNull();
    expect(isCardCharge({})).toBe(false);
    expect(isCardCharge({ method: "CARD" })).toBe(true);
  });

  it("motivo do desligamento; motivo novo sai como veio", () => {
    expect(planCardStopReason("CARD_REFUSED")).toBe("o cartão foi recusado");
    expect(planCardStopReason("ADMIN_REQUEST")).toBe("um admin pediu");
    expect(planCardStopReason("CHARGEBACK")).toBe("contestação no banco");
    expect(planCardStopReason("NEW_REASON")).toBe("NEW_REASON");
    expect(planCardStopReason(null)).toBeNull();
  });

  it("quem fez", () => {
    expect(planCardActor("system:asaas")).toBe("Asaas");
    expect(planCardActor("system:reconcile")).toBe("sistema");
    expect(planCardActor("ana@freela.com")).toBe("ana@freela.com");
    expect(planCardActor(null)).toBeNull();
    expect(planCardByActor("system:asaas")).toBe("pelo Asaas");
    expect(planCardByActor("system:reconcile")).toBe("pelo sistema");
    expect(planCardByActor("ana@freela.com")).toBe("por ana@freela.com");
    expect(planCardByActor(null)).toBeNull();
  });

  it("nome do evento; tipo novo ganha o texto de reserva, com o código", () => {
    expect(planCardEventLabel("PAYMENT_PAID")).toBe("Mensalidade paga");
    expect(planCardEventLabel("ORPHAN_PAYMENT")).toBe("Pagamento sem loja");
    expect(planCardEventLabel("PIX_REPRICED")).toBe("Pix saiu com o preço de hoje");
    expect(planCardEventLabel("SOMETHING_NEW")).toBe("Outro evento do cartão (SOMETHING_NEW)");
    expect(planCardEventLabel("toString")).toBe("Outro evento do cartão (toString)");
  });

  it.each([
    "ASAAS_EVENT",
    "CARD_REFUSED",
    "CHARGEBACK",
    "CHECKOUT_CLOSED",
    "CHECKOUT_DISCARDED",
    "CHECKOUT_FAILED",
    "CHECKOUT_OPENED",
    "LINKED",
    "LINK_EXPIRED",
    "ORPHAN_PAYMENT",
    "PAYMENT_ALREADY_APPLIED",
    "PAYMENT_DELETED",
    "PAYMENT_HELD",
    "PAYMENT_INFO",
    "PAYMENT_PAID",
    "PAYMENT_REFUSED",
    "PIX_FALLBACK",
    "PIX_FALLBACK_FAILED",
    "PIX_FALLBACK_SKIPPED",
    "PIX_REPRICED",
    "REFUND",
    "STOPPED_BY_ASAAS",
    "STOP_ALERT",
    "STOP_CONFIRMED",
    "STOP_PENDING",
    "STOP_REQUESTED",
    "SUBSCRIPTION_ENDED",
  ])("evento que a API grava tem nome próprio: %s", (kind) => {
    expect(planCardEventLabel(kind)).not.toContain(kind);
    expect(planCardEventLabel(kind)).not.toMatch(/^Outro evento/);
  });

  it("dia puro sem conta de fuso", () => {
    expect(plainDateBr("2027-01-21")).toBe("21/01/2027");
    expect(plainDateBr("2027-01-21T00:00:00.000Z")).toBe("21/01/2027");
    expect(plainDateBr("21/01/2027")).toBeNull();
    expect(plainDateBr(null)).toBeNull();
  });
});

describe("planCardErrorMessage — erros das rotas do cartão", () => {
  const error = (status: number | null, code: string | null, message: string | null) => ({
    status,
    code,
    message,
  });

  it("os códigos da rota ganham texto próprio", () => {
    expect(planCardErrorMessage(error(422, "UNDER_COURTESY", "x"), "f")).toBe(
      "Esta empresa está em cortesia. Encerre a cortesia antes de gerar o link.",
    );
    expect(planCardErrorMessage(error(409, "CARD_ALREADY_ON", "x"), "f")).toBe(
      "O cartão já está ligado neste plano.",
    );
    expect(planCardErrorMessage(error(409, "CARD_NOT_ON", "x"), "f")).toBe(
      "Esta empresa já não tem cartão ligado.",
    );
    expect(planCardErrorMessage(error(422, "CARD_UNAVAILABLE", "x"), "f")).toBe(
      "O pagamento no cartão não está ligado agora.",
    );
  });

  it("404 da própria rota sai como a API escreveu; rota que não existe e Asaas fora, o texto de quem chamou", () => {
    expect(planCardErrorMessage(error(404, null, "Loja não encontrada."), "f")).toBe(
      "Loja não encontrada.",
    );
    expect(planCardErrorMessage(error(404, null, "Cannot POST /v1/admin/x"), "f")).toBe("f");
    expect(planCardErrorMessage(error(502, "ASAAS_ERROR", "Bad gateway técnico"), "f")).toBe("f");
    expect(planCardErrorMessage(apiErrorOf(new Error("rede")), "f")).toBe("f");
  });
});

describe("tabela nova no cartão", () => {
  it("409 da tabela nova ganha texto próprio", () => {
    expect(planCardErrorMessage({ status: 409, code: "NOT_AVAILABLE_FOR_TABLE", message: "x" }, "Erro.")).toBe(
      "Esta opção não vale para empresa da tabela nova.",
    );
  });
});
