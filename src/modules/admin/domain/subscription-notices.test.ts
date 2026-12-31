import { describe, expect, it } from "vitest";

import type { StorePlanPrice } from "../infrastructure/subscriptions-api";
import {
  courtesyEndNotice,
  courtesyStartsText,
  currentPlanPriceLine,
  extendedPeriodEnd,
  paidAheadCourtesyText,
  paidAheadDirectChangeText,
  paidAheadUntil,
  paidAheadUpgradePixText,
  renewalAutoEligible,
  renewalCancelledSuffix,
  renewalPixCancelWarning,
} from "./subscription-notices";

/** Agora: 21/12/2026, 12h em Brasília. */
const NOW = new Date("2026-12-21T15:00:00.000Z");
/** CBJK: ciclo e cortesia acabam em 19/01/2027 23:59:59 de Brasília. */
const CYCLE_END = "2027-01-20T02:59:59.999Z";

const price = (over: Partial<StorePlanPrice>): StorePlanPrice => ({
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

const PREMIUM_199 = price({ storePriceInCents: 19900, chargedPriceInCents: 19900, source: "STORE" });
const VIP = price({ planCode: "VIP", planName: "Vip", catalogPriceInCents: 6990, chargedPriceInCents: 6990 });

describe("currentPlanPriceLine (8.1.1, célula Plano)", () => {
  it("(a) sem preço combinado: o preço da tabela", () => {
    expect(
      currentPlanPriceLine({ planCode: "ENTERPRISE", catalogPriceInCents: 29900, storePrices: [price({}), VIP] }),
    ).toBe("R$ 299,00/mês");
  });

  it("(b) com preço combinado: o combinado e o catálogo", () => {
    expect(
      currentPlanPriceLine({ planCode: "ENTERPRISE", catalogPriceInCents: 29900, storePrices: [PREMIUM_199, VIP] }),
    ).toBe("R$ 199,00/mês (catálogo R$ 299,00)");
  });

  it("combinado igual ao catálogo: só o valor", () => {
    const same = price({ storePriceInCents: 29900, chargedPriceInCents: 29900, source: "STORE" });
    expect(
      currentPlanPriceLine({ planCode: "ENTERPRISE", catalogPriceInCents: 29900, storePrices: [same] }),
    ).toBe("R$ 299,00/mês");
  });

  it("Grátis: nada", () => {
    expect(currentPlanPriceLine({ planCode: "FREE", catalogPriceInCents: 0, storePrices: [VIP] })).toBeNull();
  });

  it("preços ainda carregando ou com erro: nada (não chuta o da tabela)", () => {
    expect(
      currentPlanPriceLine({ planCode: "ENTERPRISE", catalogPriceInCents: 29900, storePrices: undefined }),
    ).toBeNull();
  });

  it("API sem a rota (null): o preço da tabela, que é o que ela cobra", () => {
    expect(
      currentPlanPriceLine({ planCode: "VIP", catalogPriceInCents: 6990, storePrices: null }),
    ).toBe("R$ 69,90/mês");
  });

  it("plano fora da lista da loja (inativo, sem combinado): o da tabela", () => {
    expect(
      currentPlanPriceLine({ planCode: "BASIC", catalogPriceInCents: 4990, storePrices: [VIP] }),
    ).toBe("R$ 49,90/mês");
  });
});

describe("paidAheadUntil (sinal 'pago adiantado', o mesmo da API)", () => {
  it("ciclo de agora ainda não começou: pago até o fim do ciclo", () => {
    expect(
      paidAheadUntil({
        currentPeriodStart: CYCLE_END,
        currentPeriodEnd: "2027-02-20T02:59:59.999Z",
        now: NOW,
      }),
    ).toBe("2027-02-20T02:59:59.999Z");
  });

  it("mensalidade PAGA cobrindo um ciclo que começa depois de agora (ciclo recomeçado)", () => {
    expect(
      paidAheadUntil({
        currentPeriodStart: "2026-12-21T14:00:00.000Z",
        currentPeriodEnd: "2027-02-20T02:59:59.999Z",
        renewals: [
          { status: "PAID", coversPeriodStart: CYCLE_END, coversPeriodEnd: "2027-02-20T02:59:59.999Z" },
        ],
        now: NOW,
      }),
    ).toBe("2027-02-20T02:59:59.999Z");
  });

  it("ciclo normal, sem mensalidade paga à frente: null", () => {
    expect(
      paidAheadUntil({
        currentPeriodStart: "2026-12-20T03:00:00.000Z",
        currentPeriodEnd: CYCLE_END,
        renewals: [
          { status: "PENDING", coversPeriodStart: CYCLE_END, coversPeriodEnd: CYCLE_END },
          { status: "PAID", coversPeriodStart: "2026-12-20T02:59:59.999Z", coversPeriodEnd: CYCLE_END },
          { status: "CANCELLED", coversPeriodStart: CYCLE_END, coversPeriodEnd: CYCLE_END },
        ],
        now: NOW,
      }),
    ).toBeNull();
  });

  it("mensalidade paga que não entrou no ciclo (loja em outro plano): não é pago adiantado", () => {
    expect(
      paidAheadUntil({
        currentPeriodStart: "2026-12-20T03:00:00.000Z",
        currentPeriodEnd: CYCLE_END,
        renewals: [
          { status: "PAID", coversPeriodStart: CYCLE_END, coversPeriodEnd: "2027-02-20T02:59:59.999Z" },
        ],
        now: NOW,
      }),
    ).toBeNull();
  });

  it("sem assinatura: null", () => {
    expect(paidAheadUntil({ currentPeriodStart: null, currentPeriodEnd: null, now: NOW })).toBeNull();
  });
});

describe("textos do 'pago adiantado'", () => {
  it("Pix de troca (R16)", () => {
    expect(paidAheadUpgradePixText("2027-02-20T02:59:59.999Z")).toBe(
      "Esta empresa já pagou o próximo ciclo (até 19/02/2027). Se ela subir de plano por Pix agora, o plano novo vale no dia do pagamento e o fim do ciclo continua em 19/02/2027.",
    );
  });

  it("troca direta (R13)", () => {
    expect(paidAheadDirectChangeText("2027-02-20T02:59:59.999Z")).toBe(
      "Esta empresa já pagou o próximo ciclo (até 19/02/2027). A troca vale na hora e o fim do ciclo continua em 19/02/2027.",
    );
  });

  it("cortesia (R11): começa no dia seguinte ao fim pago", () => {
    expect(
      paidAheadCourtesyText({ until: "2027-02-20T02:59:59.999Z", courtesyUntil: null, now: NOW }),
    ).toBe(
      "Esta empresa já pagou o próximo ciclo (até 19/02/2027). A cortesia começa depois dele, em 20/02/2027.",
    );
  });

  it("cortesia que já corre além do fim pago: a API não usa o fim pago, sem aviso", () => {
    expect(
      paidAheadCourtesyText({
        until: "2027-02-20T02:59:59.999Z",
        courtesyUntil: "2027-03-20T02:59:59.999Z",
        now: NOW,
      }),
    ).toBeNull();
  });

  it("courtesyStartsAt da resposta: o dia em que a cortesia começa; sem o campo, nada", () => {
    expect(courtesyStartsText("2027-02-20T02:59:59.999Z")).toBe(
      "A cortesia começa depois do mês já pago, em 20/02/2027.",
    );
    // Fim de ciclo fora das 23:59:59 (subida paga às 14:32): começa no mesmo dia.
    expect(courtesyStartsText("2027-02-21T17:32:00.000Z")).toBe(
      "A cortesia começa depois do mês já pago, em 21/02/2027.",
    );
    expect(courtesyStartsText(null)).toBeNull();
    expect(courtesyStartsText(undefined)).toBeNull();
  });
});

describe("renewalPixCancelWarning (8.1.7)", () => {
  const LIVE = { amountInCents: 19900, createdAt: "2026-12-21T15:20:00.000Z" };

  it("sem Pix da renovação em aberto (ou API sem a rota): nada, igual a hoje", () => {
    expect(renewalPixCancelWarning({ live: null, form: "EXTEND" })).toBeNull();
    expect(renewalPixCancelWarning({ live: undefined, form: "COURTESY" })).toBeNull();
  });

  it("estender: cancela e a rodada gera outro 3 dias antes do novo fim", () => {
    expect(
      renewalPixCancelWarning({
        live: LIVE,
        form: "EXTEND",
        extendedEnd: "2027-01-22T02:59:59.999Z",
        autoRenewal: true,
      }),
    ).toBe(
      "Há um Pix da renovação em aberto (R$ 199,00, gerado em 21/12). Estender o ciclo cancela esse Pix. Se a empresa já tem o código, avise que ele não vale mais. A rodada automática gera outro 3 dias antes do novo fim do ciclo (21/01).",
    );
  });

  it("estender sem dias válidos: sem a data; loja que a rodada não cobra: sem a frase da rodada", () => {
    expect(
      renewalPixCancelWarning({ live: LIVE, form: "EXTEND", extendedEnd: null, autoRenewal: true }),
    ).toMatch(/A rodada automática gera outro 3 dias antes do novo fim do ciclo\.$/);
    expect(
      renewalPixCancelWarning({ live: LIVE, form: "EXTEND", autoRenewal: false }),
    ).not.toMatch(/rodada/);
  });

  it("trocar de plano: as duas frases (plano pago e Grátis), porque a troca é no clique", () => {
    expect(renewalPixCancelWarning({ live: LIVE, form: "CHANGE_PLAN" })).toBe(
      "Há um Pix da renovação em aberto (R$ 199,00, gerado em 21/12). Trocar o plano aqui cancela esse Pix. Se a empresa já tem o código, avise que ele não vale mais. Num plano pago, a mensalidade do plano novo sai 3 dias antes do fim do ciclo novo. No Grátis não há mensalidade.",
    );
  });

  it("cortesia: durante ela não há cobrança", () => {
    expect(renewalPixCancelWarning({ live: LIVE, form: "COURTESY" })).toBe(
      "Há um Pix da renovação em aberto (R$ 199,00, gerado em 21/12). Dar a cortesia cancela esse Pix. Se a empresa já tem o código, avise que ele não vale mais. Durante a cortesia não há cobrança.",
    );
  });

  it("depois de salvar: a frase só quando a API cancelou algum", () => {
    expect(renewalCancelledSuffix(0)).toBe("");
    expect(renewalCancelledSuffix(undefined)).toBe("");
    expect(renewalCancelledSuffix(1)).toBe(" Pix da renovação cancelado: avise a empresa.");
    expect(renewalCancelledSuffix(2)).toBe(" 2 Pix da renovação cancelados: avise a empresa.");
  });
});

describe("extendedPeriodEnd e renewalAutoEligible", () => {
  it("parte do fim de agora e soma os dias, como a API", () => {
    expect(extendedPeriodEnd(CYCLE_END, 2, NOW)).toBe("2027-01-22T02:59:59.999Z");
  });

  it("ciclo já acabou: parte de agora", () => {
    expect(extendedPeriodEnd("2026-12-01T00:00:00.000Z", 1, NOW)).toBe("2026-12-22T15:00:00.000Z");
  });

  it("dias fora de 1..365: null", () => {
    expect(extendedPeriodEnd(CYCLE_END, 0, NOW)).toBeNull();
    expect(extendedPeriodEnd(CYCLE_END, Number.NaN, NOW)).toBeNull();
    expect(extendedPeriodEnd(CYCLE_END, 366, NOW)).toBeNull();
  });

  it("a rodada só cobra plano pago, sem cortesia, sem saída nem descida marcada", () => {
    const base = { planCode: "ENTERPRISE" as const, courtesyUntil: null, now: NOW };
    expect(renewalAutoEligible(base)).toBe(true);
    expect(renewalAutoEligible({ ...base, planCode: "FREE" })).toBe(false);
    expect(renewalAutoEligible({ ...base, courtesyUntil: CYCLE_END })).toBe(false);
    expect(renewalAutoEligible({ ...base, courtesyUntil: "2026-12-01T00:00:00.000Z" })).toBe(true);
    expect(renewalAutoEligible({ ...base, scheduledPlanCode: "VIP" })).toBe(false);
    expect(renewalAutoEligible({ ...base, cancelAtPeriodEnd: true })).toBe(false);
  });
});

describe("courtesyEndNotice (loja em cortesia: o que acontece quando ela acaba)", () => {
  const CBJK = {
    planCode: "ENTERPRISE" as const,
    currentPeriodEnd: CYCLE_END,
    courtesyUntil: CYCLE_END,
    scheduledPlanCode: null,
    cancelAtPeriodEnd: false,
  };

  it("CBJK em 21/12: volta ao Grátis sem Pix; encerre antes de 16/01 (a rodada gera sozinha)", () => {
    const notice = courtesyEndNotice({ ...CBJK, now: NOW });
    expect(notice?.text).toBe(
      "Quando a cortesia acabar, em 19/01/2027, a empresa volta ao Grátis se ninguém gerar o Pix da renovação. Durante a cortesia, a rodada automática não gera esse Pix e o painel não deixa gerar. Para ela continuar no Premium pagando, encerre a cortesia antes de 16/01/2027: a rodada automática gera o Pix sozinha 3 dias antes do fim do ciclo. Ou encerre e use “Gerar Pix para renovar o plano atual”.",
    );
    expect(notice?.short).toBe(
      "Quando a cortesia acabar, em 19/01/2027, a empresa volta ao Grátis se ninguém gerar este Pix. Encerre a cortesia para poder gerar.",
    );
  });

  it("a partir de 16/01: só o caminho do painel", () => {
    const notice = courtesyEndNotice({ ...CBJK, now: new Date("2027-01-16T15:00:00.000Z") });
    expect(notice?.text).toMatch(
      /Para ela continuar no Premium pagando, encerre a cortesia e use “Gerar Pix para renovar o plano atual”\.$/,
    );
    expect(notice?.text).not.toMatch(/antes de/);
  });

  it("API sem a rota da renovação (404): a queda para o Grátis continua, sem falar do botão do painel", () => {
    expect(courtesyEndNotice({ ...CBJK, adminPix: false, now: NOW })?.text).toBe(
      "Quando a cortesia acabar, em 19/01/2027, a empresa volta ao Grátis se ninguém gerar o Pix da renovação. Durante a cortesia, a rodada automática não gera esse Pix. Para ela continuar no Premium pagando, encerre a cortesia antes de 16/01/2027: a rodada automática gera o Pix sozinha 3 dias antes do fim do ciclo.",
    );
    expect(
      courtesyEndNotice({ ...CBJK, adminPix: false, now: new Date("2027-01-16T15:00:00.000Z") })?.text,
    ).toBe(
      "Quando a cortesia acabar, em 19/01/2027, a empresa volta ao Grátis se ninguém gerar o Pix da renovação. Durante a cortesia, a rodada automática não gera esse Pix.",
    );
  });

  it("não é verdade, então não aparece: sem cortesia, Grátis, saída ou descida marcada, ciclo além da cortesia", () => {
    expect(courtesyEndNotice({ ...CBJK, courtesyUntil: null, now: NOW })).toBeNull();
    expect(
      courtesyEndNotice({ ...CBJK, courtesyUntil: "2026-12-01T00:00:00.000Z", now: NOW }),
    ).toBeNull();
    expect(courtesyEndNotice({ ...CBJK, planCode: "FREE", now: NOW })).toBeNull();
    expect(courtesyEndNotice({ ...CBJK, scheduledPlanCode: "VIP", now: NOW })).toBeNull();
    expect(courtesyEndNotice({ ...CBJK, cancelAtPeriodEnd: true, now: NOW })).toBeNull();
    // Ciclo estendido depois da cortesia: a rodada gera o Pix depois que a cortesia acaba.
    expect(
      courtesyEndNotice({ ...CBJK, currentPeriodEnd: "2027-01-25T02:59:59.999Z", now: NOW }),
    ).toBeNull();
  });
});

describe("preço da empresa da tabela nova", () => {
  it("a linha do preço é a da API", () => {
    expect(
      currentPlanPriceLine({
        planCode: "ENTERPRISE",
        catalogPriceInCents: 29900,
        storePrices: null,
        display: { name: "Premium 15", priceLabel: "R$ 149,90 a cada 30 dias" },
      }),
    ).toBe("R$ 149,90 a cada 30 dias");
  });
});
