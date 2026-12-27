import { describe, expect, it } from "vitest";

import type { StoreOpenCharge, StorePlanPrice } from "../infrastructure/subscriptions-api";
import {
  brtDayLabel,
  centsToPriceInput,
  coversFromDayLabel,
  isPlanPriceReasonOk,
  isoDayLabel,
  livePlanChargeValue,
  oldAppsWarning,
  oldPriceChargeText,
  oldPriceLine,
  parsePlanPriceInput,
  pixPlanValueText,
  planPriceAdminLabel,
  planPriceDeltaText,
  planPriceErrorMessage,
  planPriceInputError,
  planPriceRowText,
  renewalChargeErrorMessage,
  renewalPeriodLabel,
  validUntilLabel,
  withStorePrices,
  oldPriceCardText,
  planPriceCardNow,
} from "./plan-price";
import { pixPlanOptions } from "./plan-charge";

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

// ─── Bloco "Cobrar por Pix" (troca de plano), 8.1.4 / T-ADM-5 ───────────────
// A API cobra no Pix de troca o preço combinado da loja (`chargedPriceInCents`).
// (a) sem preço combinado: o valor e o texto de antes; (b) com: o combinado.

/** Tabela de planos: Grátis R$ 0, Vip R$ 69,90, Premium R$ 299,00. */
const CATALOG = [
  { code: "FREE" as const, monthlyPriceInCents: 0 },
  { code: "VIP" as const, monthlyPriceInCents: 6990 },
  { code: "ENTERPRISE" as const, monthlyPriceInCents: 29900 },
];
const VIP_TABLE = price({ planCode: "VIP", planName: "Vip", catalogPriceInCents: 6990, chargedPriceInCents: 6990 });
const PREMIUM_TABLE = price();
const PREMIUM_199 = price({ storePriceInCents: 19900, chargedPriceInCents: 19900, source: "STORE" });

describe("withStorePrices — valor das opções do Pix de troca", () => {
  it("(a) sem a lista da loja (API sem preço combinado): o mesmo valor e rótulo de antes", () => {
    const before = pixPlanOptions(CATALOG, 0);
    const out = withStorePrices(before, null);
    expect(out.map(({ value, label, priceInCents }) => ({ value, label, priceInCents }))).toEqual(before);
    expect(out.every((option) => !option.storePrice)).toBe(true);
    expect(out.map((option) => option.catalogPriceInCents)).toEqual([6990, 29900]);
  });

  it("(a) lista da loja sem preço combinado: igual à tabela", () => {
    const out = withStorePrices(pixPlanOptions(CATALOG, 0), [VIP_TABLE, PREMIUM_TABLE]);
    expect(out).toEqual([
      { value: "VIP", label: "Vip · R$ 69,90/mês", priceInCents: 6990, catalogPriceInCents: 6990, storePrice: false },
      { value: "ENTERPRISE", label: "Premium · R$ 299,00/mês", priceInCents: 29900, catalogPriceInCents: 29900, storePrice: false },
    ]);
  });

  it("(b) Premium combinado a R$ 199,00: valor e rótulo com o combinado (a tabela fica na frase de baixo)", () => {
    const out = withStorePrices(pixPlanOptions(CATALOG, 6990), [VIP_TABLE, PREMIUM_199]);
    expect(out).toEqual([
      {
        value: "ENTERPRISE",
        label: "Premium · R$ 199,00/mês",
        priceInCents: 19900,
        catalogPriceInCents: 29900,
        storePrice: true,
      },
    ]);
  });

  it("R3: quais planos entram continua pela tabela (Premium combinado abaixo do Vip ainda é subida)", () => {
    const premium4990 = price({ storePriceInCents: 4990, chargedPriceInCents: 4990, source: "STORE" });
    const out = withStorePrices(pixPlanOptions(CATALOG, 6990), [VIP_TABLE, premium4990]);
    expect(out.map((option) => [option.value, option.priceInCents])).toEqual([["ENTERPRISE", 4990]]);
    // Loja no Premium: nenhum, mesmo com o Vip mais barato na tabela.
    expect(withStorePrices(pixPlanOptions(CATALOG, 29900), [VIP_TABLE, premium4990])).toEqual([]);
  });

  it("plano que não veio na lista da loja fica com o valor da tabela", () => {
    const out = withStorePrices(pixPlanOptions(CATALOG, 0), [PREMIUM_199]);
    expect(out.map((option) => [option.value, option.priceInCents, option.storePrice])).toEqual([
      ["VIP", 6990, false],
      ["ENTERPRISE", 19900, true],
    ]);
  });
});

describe("pixPlanValueText — de onde vem o valor do Pix que vai ser gerado", () => {
  it("(a) sem preço combinado: o texto de antes", () => {
    const [premium] = withStorePrices(pixPlanOptions(CATALOG, 6990), [PREMIUM_TABLE]);
    expect(pixPlanValueText(premium)).toBe(
      "Valor: R$ 299,00, a mensalidade cheia do plano Premium na tabela de planos. Sem proporcional. O Pix vale por 24 horas.",
    );
  });

  it("(b) com preço combinado: o combinado, e a tabela entre parênteses", () => {
    const [premium] = withStorePrices(pixPlanOptions(CATALOG, 6990), [PREMIUM_199]);
    expect(pixPlanValueText(premium)).toBe(
      "Valor: R$ 199,00, o preço combinado desta empresa para o Premium (catálogo R$ 299,00). Sem proporcional. O Pix vale por 24 horas.",
    );
  });

  it("preço combinado igual à tabela: diz que é o combinado, sem a tabela repetida", () => {
    const same = price({ storePriceInCents: 29900, chargedPriceInCents: 29900, source: "STORE" });
    const [premium] = withStorePrices(pixPlanOptions(CATALOG, 6990), [same]);
    expect(premium.label).toBe("Premium · R$ 299,00/mês");
    expect(pixPlanValueText(premium)).toBe(
      "Valor: R$ 299,00, o preço combinado desta empresa para o Premium. Sem proporcional. O Pix vale por 24 horas.",
    );
  });
});

describe("livePlanChargeValue — o Pix de troca em aberto", () => {
  const TABLE_TEXT =
    "Valor: mensalidade cheia do plano Premium, da tabela de planos, lida na hora de gerar. Sem proporcional.";

  it("(a) sem a lista da loja: o texto de antes", () => {
    expect(livePlanChargeValue({ planCode: "ENTERPRISE", amountInCents: 29900 }, null)).toEqual({
      text: TABLE_TEXT,
      oldPriceText: null,
    });
  });

  it("(a) Pix com o valor da tabela e sem preço combinado: o texto de antes", () => {
    expect(
      livePlanChargeValue({ planCode: "ENTERPRISE", amountInCents: 29900 }, [PREMIUM_TABLE]),
    ).toEqual({ text: TABLE_TEXT, oldPriceText: null });
  });

  it("(b) Pix com o preço combinado: diz que é o combinado (não 'da tabela')", () => {
    expect(
      livePlanChargeValue({ planCode: "ENTERPRISE", amountInCents: 19900 }, [PREMIUM_199]),
    ).toEqual({
      text: "Valor: R$ 199,00, o preço combinado desta empresa para o Premium (catálogo R$ 299,00), lido na hora de gerar. Sem proporcional.",
      oldPriceText: null,
    });
  });

  it("Pix de R$ 299,00 gerado antes do preço combinado: valor gravado, sem afirmar a origem, e a linha do valor antigo", () => {
    expect(
      livePlanChargeValue({ planCode: "ENTERPRISE", amountInCents: 29900 }, [PREMIUM_199]),
    ).toEqual({
      text: "Valor: R$ 299,00, gravado no Pix na hora de gerar. Sem proporcional.",
      oldPriceText:
        "Este Pix tem o valor antigo (R$ 299,00). O valor de agora é R$ 199,00. Para cobrar o valor novo, cancele este Pix e gere outro.",
    });
  });

  it("sem como gerar outro (cortesia, plano que não é subida): só a linha do valor antigo, sem mandar cancelar", () => {
    expect(
      livePlanChargeValue({ planCode: "ENTERPRISE", amountInCents: 29900 }, [PREMIUM_199], false)
        .oldPriceText,
    ).toBe("Este Pix tem o valor antigo (R$ 299,00). O valor de agora é R$ 199,00.");
  });

  it("Pix de R$ 199,00 depois que o preço combinado foi tirado: volta a R$ 299,00", () => {
    expect(
      livePlanChargeValue({ planCode: "ENTERPRISE", amountInCents: 19900 }, [PREMIUM_TABLE]),
    ).toEqual({
      text: "Valor: R$ 199,00, gravado no Pix na hora de gerar. Sem proporcional.",
      oldPriceText:
        "Este Pix tem o valor antigo (R$ 199,00). O valor de agora é R$ 299,00. Para cobrar o valor novo, cancele este Pix e gere outro.",
    });
  });

  it("plano do Pix fora da lista da loja: o texto de antes", () => {
    expect(livePlanChargeValue({ planCode: "VIP", amountInCents: 6990 }, [PREMIUM_199]).text).toBe(
      "Valor: mensalidade cheia do plano Vip, da tabela de planos, lida na hora de gerar. Sem proporcional.",
    );
  });
});

describe("cartão com o valor antigo (seção 9.2)", () => {
  it("ligado e link em aberto: os dois textos, com os valores", () => {
    expect(oldPriceCardText({ status: "ON", amountInCents: 29900 }, 19900)).toBe(
      "Esta empresa paga no cartão R$ 299,00 por mês. O cartão continua com o valor antigo. Para passar a R$ 199,00, desligue o cartão e gere um link novo.",
    );
    expect(oldPriceCardText({ status: "PENDING", amountInCents: 29900 }, 19900)).toBe(
      "Há um link do cartão em aberto com R$ 299,00 por mês. Para passar a R$ 199,00, cancele esse link e gere outro.",
    );
  });

  it("com a taxa do cartão: compara com o preço novo já somado à taxa", () => {
    const fee = { percent: 2.99, fixedCents: 49 };
    expect(oldPriceCardText({ status: "ON", amountInCents: 20544, fee }, 19900)).toBeNull();
    expect(oldPriceCardText({ status: "ON", amountInCents: 30843, fee }, 19900)).toBe(
      "Esta empresa paga no cartão R$ 308,43 por mês. O cartão continua com o valor antigo. Para passar a R$ 205,44 (com a taxa do cartão), desligue o cartão e gere um link novo.",
    );
  });

  it("mesmo valor, sem cartão ou API sem o campo: nada", () => {
    expect(oldPriceCardText({ status: "ON", amountInCents: 19900 }, 19900)).toBeNull();
    expect(oldPriceCardText(null, 19900)).toBeNull();
    expect(oldPriceCardText(undefined, 19900)).toBeNull();
  });

  it("a leitura do cartão da loja corrige o que veio ao salvar", () => {
    const saved = { status: "ON", amountInCents: 29900 } as const;
    const current = { status: "ACTIVE", planCode: "ENTERPRISE", amountInCents: 29900 };
    expect(planPriceCardNow(saved, "ENTERPRISE", undefined)).toEqual(saved); // ainda não leu
    expect(planPriceCardNow(saved, "ENTERPRISE", current)).toEqual(saved);
    expect(planPriceCardNow(saved, "ENTERPRISE", null)).toBeNull();
    expect(planPriceCardNow(saved, "ENTERPRISE", { ...current, status: "STOPPED" })).toBeNull();
    expect(
      planPriceCardNow(saved, "ENTERPRISE", {
        ...current,
        status: "PENDING_SETUP",
        amountInCents: 19900,
      }),
    ).toEqual({ status: "PENDING", amountInCents: 19900 });
    // O cartão mostrado é o de outro plano: vale o que a troca de preço disse.
    expect(planPriceCardNow(saved, "ENTERPRISE", { ...current, planCode: "VIP" })).toEqual(saved);
  });
});
