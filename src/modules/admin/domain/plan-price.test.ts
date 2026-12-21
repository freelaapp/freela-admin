import { describe, expect, it } from "vitest";

import type { StoreOpenCharge, StorePlanPrice } from "../infrastructure/subscriptions-api";
import {
  brtDayLabel,
  centsToPriceInput,
  coversFromDayLabel,
  isPlanPriceReasonOk,
  isoDayLabel,
  oldAppsWarning,
  oldPriceChargeText,
  oldPriceLine,
  parsePlanPriceInput,
  planPriceAdminLabel,
  planPriceDeltaText,
  planPriceErrorMessage,
  planPriceInputError,
  planPriceRowText,
  renewalChargeErrorMessage,
  renewalPeriodLabel,
  validUntilLabel,
} from "./plan-price";

const price = (over: Partial<StorePlanPrice> = {}): StorePlanPrice => ({
  planCode: "ENTERPRISE",
  planName: "Premium",
  isActive: true,
  catalogPriceInCents: 29900,
  storePriceInCents: null,
  chargedPriceInCents: 29900,
  source: "CATALOG",
  updatedAt: null,
  updatedByAdminEmail: null,
  ...over,
});

describe("valor digitado pelo admin", () => {
  it.each([
    ["199,00", 19900],
    ["199", 19900],
    ["199,5", 19950],
    ["1.234,56", 123456],
    ["1234,56", 123456],
    ["R$ 49,90", 4990],
    [" 9.999,99 ", 999999],
    ["69.90", 6990],
  ])("%s → %i centavos inteiros", (raw, cents) => {
    const out = parsePlanPriceInput(raw);
    expect(out).toBe(cents);
    expect(Number.isInteger(out)).toBe(true);
  });

  it.each(["", "abc", "-10,00", "1,234", "12.34.56", "1.23,00", "199,001", "1e3"])(
    "recusa %j",
    (raw) => {
      expect(parsePlanPriceInput(raw)).toBeNull();
    },
  );

  it("recusa fora da faixa de R$ 1,00 a R$ 9.999,99 e aceita as pontas", () => {
    expect(planPriceInputError(null)).toBe("Digite o valor por mês, como 199,00.");
    expect(planPriceInputError(99)).toBe("O valor tem de ficar entre R$ 1,00 e R$ 9.999,99.");
    expect(planPriceInputError(1_000_000)).toBe("O valor tem de ficar entre R$ 1,00 e R$ 9.999,99.");
    expect(planPriceInputError(100)).toBeNull();
    expect(planPriceInputError(999_999)).toBeNull();
    expect(planPriceInputError(parsePlanPriceInput("0,99"))).not.toBeNull();
  });

  it("o valor do campo ao abrir \"Trocar\" volta igual pelo leitor", () => {
    expect(centsToPriceInput(19900)).toBe("199,00");
    expect(centsToPriceInput(123456)).toBe("1234,56");
    expect(parsePlanPriceInput(centsToPriceInput(4990))).toBe(4990);
  });

  it("motivo: pelo menos 3 letras sem os espaços das pontas, até 300", () => {
    expect(isPlanPriceReasonOk("ab")).toBe(false);
    expect(isPlanPriceReasonOk("  ab  ")).toBe(false);
    expect(isPlanPriceReasonOk("abc")).toBe(true);
    expect(isPlanPriceReasonOk("a".repeat(300))).toBe(true);
    expect(isPlanPriceReasonOk("a".repeat(301))).toBe(false);
  });
});

describe("rótulos do preço", () => {
  it("com preço combinado mostra o catálogo; sem, só o valor", () => {
    expect(planPriceAdminLabel({ amountInCents: 19900, catalogPriceInCents: 29900 })).toBe(
      "R$ 199,00 (catálogo R$ 299,00)",
    );
    expect(planPriceAdminLabel({ amountInCents: 29900, catalogPriceInCents: 29900 })).toBe(
      "R$ 299,00",
    );
  });

  it("linha do plano: tabela, combinado e fora de venda", () => {
    expect(planPriceRowText(price({ planCode: "VIP", planName: "Vip", catalogPriceInCents: 6990, chargedPriceInCents: 6990 }))).toBe(
      "Vip · R$ 69,90/mês, preço da tabela",
    );
    expect(
      planPriceRowText(price({ storePriceInCents: 19900, chargedPriceInCents: 19900, source: "STORE" })),
    ).toBe("Premium · R$ 199,00/mês (catálogo R$ 299,00)");
    expect(
      planPriceRowText(
        price({
          planCode: "BASIC",
          planName: "Básico",
          isActive: false,
          catalogPriceInCents: 4990,
          storePriceInCents: 3990,
          chargedPriceInCents: 3990,
          source: "STORE",
        }),
      ),
    ).toBe("Básico (fora de venda) · R$ 39,90/mês");
  });

  it("sem nome do plano na resposta usa o rótulo do painel", () => {
    expect(planPriceRowText(price({ planName: null }))).toBe(
      "Premium · R$ 299,00/mês, preço da tabela",
    );
  });

  it("conta ao vivo: a menos, a mais e igual", () => {
    expect(
      planPriceDeltaText({ amountInCents: 19900, catalogPriceInCents: 29900, planName: "Premium" }),
    ).toBe("A empresa vai pagar R$ 199,00 por mês no Premium (catálogo R$ 299,00, R$ 100,00 a menos).");
    expect(
      planPriceDeltaText({ amountInCents: 34900, catalogPriceInCents: 29900, planName: "Premium" }),
    ).toBe("A empresa vai pagar R$ 349,00 por mês no Premium (catálogo R$ 299,00, R$ 50,00 a mais).");
    expect(
      planPriceDeltaText({ amountInCents: 29900, catalogPriceInCents: 29900, planName: "Premium" }),
    ).toBe("A empresa vai pagar R$ 299,00 por mês no Premium (catálogo R$ 299,00, o mesmo valor).");
  });

  it("aviso dos apps antigos só quando o valor passa do catálogo", () => {
    expect(oldAppsWarning({ amountInCents: 19900, catalogPriceInCents: 29900 })).toBeNull();
    expect(oldAppsWarning({ amountInCents: 29900, catalogPriceInCents: 29900 })).toBeNull();
    expect(oldAppsWarning({ amountInCents: 34900, catalogPriceInCents: 29900 })).toBe(
      "Nos aplicativos antigos (1.0.58 e 1.0.59), o cartão do plano ainda mostra R$ 299,00. O Pix sai com R$ 349,00, e a empresa vê esse valor antes de pagar.",
    );
  });
});

describe("datas em Brasília", () => {
  it("dia pronto da API é lido pelo texto", () => {
    expect(isoDayLabel("2027-01-20")).toBe("20/01/2027");
    expect(isoDayLabel(null)).toBe("—");
  });

  it("primeiro dia pago: fim do ciclo às 23:59:59 (.000 e .999) → dia seguinte", () => {
    // 19/01/2027 23:59:59 em Brasília (UTC−3).
    expect(coversFromDayLabel("2027-01-20T02:59:59.999Z")).toBe("20/01/2027");
    expect(coversFromDayLabel("2027-01-20T02:59:59.000Z")).toBe("20/01/2027");
    // Ciclo que vira no meio do dia: o próprio dia.
    expect(coversFromDayLabel("2027-01-20T15:00:00.000Z")).toBe("20/01/2027");
    // 23:59:58 ainda é o próprio dia.
    expect(coversFromDayLabel("2027-01-20T02:59:58.000Z")).toBe("19/01/2027");
    // Virada de mês e de ano.
    expect(coversFromDayLabel("2027-01-01T02:59:59.999Z")).toBe("01/01/2027");
  });

  it("último dia pago e validade em Brasília, não no fuso do navegador", () => {
    expect(brtDayLabel("2027-02-20T02:59:59.999Z")).toBe("19/02/2027");
    expect(validUntilLabel("2027-01-23T02:59:59.999Z")).toBe("22/01/2027, 23h59");
  });

  it("período da renovação: dias da API quando vêm, senão a conta pelos instantes", () => {
    expect(
      renewalPeriodLabel({ coversFromDate: "2027-01-20", coversUntilDate: "2027-02-19" }),
    ).toBe("de 20/01/2027 a 19/02/2027");
    expect(
      renewalPeriodLabel({
        coversPeriodStart: "2027-01-20T02:59:59.999Z",
        coversPeriodEnd: "2027-02-20T02:59:59.999Z",
      }),
    ).toBe("de 20/01/2027 a 19/02/2027");
  });
});

describe("Pix em aberto com o valor antigo", () => {
  const renewal: StoreOpenCharge = {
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

  it("renovação: valor antigo, período e valor de agora", () => {
    expect(oldPriceChargeText(renewal)).toBe(
      "Há um Pix em aberto com o valor antigo: R$ 299,00 (Premium, renovação de 20/01/2027 a 19/02/2027). O valor de agora é R$ 199,00. O Pix não muda sozinho, porque a empresa pode já estar com o código.",
    );
  });

  it("troca de plano: validade do Pix", () => {
    expect(
      oldPriceChargeText({
        ...renewal,
        kind: "UPGRADE",
        expiresAt: "2026-12-22T17:32:00.000Z",
        coversPeriodStart: null,
        coversPeriodEnd: null,
      }),
    ).toBe(
      "Há um Pix em aberto com o valor antigo: R$ 299,00 (Premium, troca de plano, vale até 22/12/2026, 14h32). O valor de agora é R$ 199,00. O Pix não muda sozinho, porque a empresa pode já estar com o código.",
    );
  });

  it("linha curta do bloco da renovação", () => {
    expect(oldPriceLine(29900, 19900)).toBe(
      "Este Pix tem o valor antigo (R$ 299,00). O valor de agora é R$ 199,00.",
    );
  });
});

describe("erros", () => {
  const err = (over: Partial<{ status: number | null; code: string | null; message: string | null }>) => ({
    status: 422,
    code: null,
    message: null,
    ...over,
  });

  it("preço: texto por código, 404 da própria rota como veio, resto genérico", () => {
    expect(planPriceErrorMessage(err({ code: "PLAN_NOT_PRICEABLE" }))).toBe(
      "Só dá para combinar preço de plano pago e ativo.",
    );
    expect(planPriceErrorMessage(err({ code: "INVALID_PRICE" }))).toBe(
      "O valor tem de ficar entre R$ 1,00 e R$ 9.999,99.",
    );
    expect(planPriceErrorMessage(err({ code: "REASON_REQUIRED" }))).toBe(
      "Escreva o motivo (pelo menos 3 letras).",
    );
    expect(planPriceErrorMessage(err({ status: 404, message: "Loja não encontrada." }))).toBe(
      "Loja não encontrada.",
    );
    expect(planPriceErrorMessage(err({ status: 404, message: "Cannot PUT /v1/…" }))).toBe(
      "Não deu para salvar. Tente de novo.",
    );
    expect(planPriceErrorMessage(err({ status: 500, code: "X", message: "boom" }))).toBe(
      "Não deu para salvar. Tente de novo.",
    );
  });

  it("renovação: o texto da API vai como veio; sem texto ou rota inexistente, o simples", () => {
    expect(
      renewalChargeErrorMessage({
        message: "O Pix antigo foi cancelado e a Woovi não gerou o novo. A empresa está SEM Pix para este ciclo.",
      }),
    ).toBe("O Pix antigo foi cancelado e a Woovi não gerou o novo. A empresa está SEM Pix para este ciclo.");
    expect(renewalChargeErrorMessage({ message: null })).toBe(
      "Não deu para gerar o Pix. Tente de novo.",
    );
    expect(renewalChargeErrorMessage({ message: "Cannot POST /v1/admin/…" })).toBe(
      "Não deu para gerar o Pix. Tente de novo.",
    );
  });
});
