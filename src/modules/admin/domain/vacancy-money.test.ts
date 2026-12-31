import { describe, expect, it } from "vitest";

import { computeVacancyMoney, INSS_RATE_PERCENT } from "./vacancy-money";

/**
 * Espelha a decisão do dono (2026-09-05): a plataforma cobra do contratante SÓ o
 * serviço (cobrança = base). O repasse é IMUTÁVEL (= repasseLiquidoInCents
 * decomposto) e o INSS é PROVISÃO recolhida À PARTE pelo contratante (guia/eSocial),
 * fora da plataforma — NÃO entra na cobrança nem sai do repasse. Nossa margem
 * (resíduo) = base − repasse (= taxa de serviço + pix + seguro). Referência 6h
 * Garçom empresa: base 15600, repasse 11995, INSS 1319 (à parte), cobrança 15600,
 * resíduo 3605.
 */
describe("computeVacancyMoney", () => {
  it("decomposto (empresa): usa o repasse real, cobrança = só o serviço, INSS à parte, resíduo = base − repasse", () => {
    const m = computeVacancyMoney({
      payment: 15600,
      freelancerAmountInCents: 12480, // net 80% legado — deve ser IGNORADO
      platformFeeInCents: 3120,
      fixedFeeInCents: 185,
      repasseLiquidoInCents: 11995,
    });

    expect(m.decomposed).toBe(true);
    expect(m.repasseCents).toBe(11995); // repasse real, não o net de 80% (12480)
    expect(m.inssCents).toBe(1319); // round(11995 × 11%) — informativo, a recolher à parte
    expect(m.contractorPaidCents).toBe(15600); // = base (só o serviço; INSS é à parte, fora da plataforma)
    // Sem os campos explícitos da API cai na conta antiga: 15600 − 11995.
    expect(m.residuoCents).toBe(3605);
    expect(m.reconciles).toBe(true);
  });

  it("decomposto com os campos da API: taxa/pix/seguro/INSS vêm de lá e a conta fecha", () => {
    // Vaga real de produção (09/09/2026): 156,06 = 31,21 + 1,85 + 3,00 + 120,00; INSS 13,20 à parte.
    const m = computeVacancyMoney({
      payment: 15606,
      freelancerAmountInCents: 12484, // net legado — ignorado
      platformFeeInCents: 3122, // bruto — ignorado (a taxa decomposta manda)
      fixedFeeInCents: 185,
      repasseLiquidoInCents: 12000,
      taxaServicoInCents: 3121,
      seguroInCents: 300,
      inssInCents: 1320,
      providerTakeInCents: 12000,
      platformMarginInCents: 3121,
      subscriptionDiscountInCents: 0,
    });
    expect(m.repasseCents).toBe(12000);
    expect(m.taxaServicoCents).toBe(3121);
    expect(m.pixCents).toBe(185);
    expect(m.seguroCents).toBe(300);
    expect(m.inssCents).toBe(1320); // o da API, não recalculado
    expect(m.residuoCents).toBe(3121 + 185); // margem + pix; seguro vai à seguradora
    expect(m.reconciles).toBe(true);
    expect(m.taxaServicoCents! + m.pixCents! + m.seguroCents! + m.repasseCents).toBe(15606);
  });

  it("decomposto com plano: a taxa da API já vem líquida do desconto e o desconto aparece", () => {
    // Produção: base 126,00, desconto 12,60 → taxa 12,60 (bruta 25,20); pago 113,40.
    const m = computeVacancyMoney({
      payment: 11340,
      platformFeeInCents: 2520,
      fixedFeeInCents: 185,
      repasseLiquidoInCents: 9595,
      taxaServicoInCents: 1260,
      seguroInCents: 300,
      inssInCents: 1055,
      subscriptionDiscountInCents: 1260,
    });
    expect(m.taxaServicoCents).toBe(1260);
    expect(m.discountCents).toBe(1260);
    expect(m.reconciles).toBe(true);
  });

  it("taxa 41,21 com extra 10,00 → intermediação 31,21 + vaga extra 10,00; o total não muda", () => {
    // Coco Bambu Osasco (22/10), garçom no Grátis depois da cota: a API soma a vaga
    // extra dentro da taxa (31,21 + 10,00 = 41,21) e do valor (156,06 + 10,00).
    const m = computeVacancyMoney({
      payment: 16606,
      fixedFeeInCents: 185,
      repasseLiquidoInCents: 12000,
      taxaServicoInCents: 4121,
      seguroInCents: 300,
      inssInCents: 1320,
      providerTakeInCents: 12000,
      platformMarginInCents: 4121,
      subscriptionDiscountInCents: 0,
      extraJobFeeInCents: 1000,
    });
    expect(m.extraJobFeeCents).toBe(1000);
    expect(m.intermediationCents).toBe(3121);
    expect(m.taxaServicoCents).toBe(4121); // o campo da API segue igual
    expect(m.contractorPaidCents).toBe(16606);
    expect(m.residuoCents).toBe(4121 + 185); // intermediação + vaga extra + Pix
    expect(m.reconciles).toBe(true);
    expect(
      m.intermediationCents! + m.extraJobFeeCents + m.pixCents! + m.seguroCents! + m.repasseCents,
    ).toBe(16606);
  });

  it("sem vaga extra (ou API sem o campo): intermediação = taxa e extra 0", () => {
    const m = computeVacancyMoney({
      payment: 15606,
      fixedFeeInCents: 185,
      repasseLiquidoInCents: 12000,
      taxaServicoInCents: 3121,
      seguroInCents: 300,
    });
    expect(m.extraJobFeeCents).toBe(0);
    expect(m.intermediationCents).toBe(3121);
  });

  it("legado: a margem antiga não inclui a vaga extra, então não desconta", () => {
    const m = computeVacancyMoney({
      payment: 16185,
      freelancerAmountInCents: 12000,
      platformFeeInCents: 3000,
      fixedFeeInCents: 185,
      extraJobFeeInCents: 1000,
    });
    expect(m.extraJobFeeCents).toBe(1000);
    expect(m.intermediationCents).toBe(3000);
    expect(m.residuoCents).toBe(3000 + 185); // conta legada intacta
  });

  it("sem taxa conhecida: intermediação null", () => {
    const m = computeVacancyMoney({ payment: 10000, extraJobFeeInCents: 1000 });
    expect(m.intermediationCents).toBeNull();
  });

  it("decomposto que NÃO fecha: sinaliza para o painel alertar", () => {
    const m = computeVacancyMoney({
      payment: 15000,
      fixedFeeInCents: 185,
      repasseLiquidoInCents: 12000,
      taxaServicoInCents: 3121,
      seguroInCents: 300,
    });
    expect(m.reconciles).toBe(false);
  });

  it("legado (Casa / flag OFF / vaga antiga): net de 80%, sem INSS, resíduo = taxa + fixa", () => {
    const m = computeVacancyMoney({
      payment: 15000,
      freelancerAmountInCents: 12000,
      platformFeeInCents: 3000,
      fixedFeeInCents: 185,
      repasseLiquidoInCents: null,
    });

    expect(m.decomposed).toBe(false);
    expect(m.repasseCents).toBe(12000);
    expect(m.inssCents).toBe(0);
    expect(m.contractorPaidCents).toBe(15000); // = base, sem INSS (legado nunca decompõe)
    expect(m.residuoCents).toBe(3185); // 3000 + 185 (taxa % + taxa fixa)
    expect(m.reconciles).toBe(true);
  });

  it("legado com plano: a margem é a taxa bruta menos o desconto (a bruta sozinha inflava)", () => {
    const m = computeVacancyMoney({
      payment: 14685, // 15000 − 500 + 185
      freelancerAmountInCents: 12000,
      platformFeeInCents: 3000,
      fixedFeeInCents: 185,
      subscriptionDiscountInCents: 500,
    });
    expect(m.taxaServicoCents).toBe(2500);
    expect(m.discountCents).toBe(500);
    expect(m.residuoCents).toBe(2500 + 185);
  });

  it("legado com campos ausentes: trata como 0 (sem quebrar)", () => {
    const m = computeVacancyMoney({ payment: 10000 });
    expect(m.decomposed).toBe(false);
    expect(m.repasseCents).toBe(0);
    expect(m.inssCents).toBe(0);
    expect(m.contractorPaidCents).toBe(10000);
    expect(m.residuoCents).toBe(0);
  });

  it("INSS_RATE_PERCENT espelha o backend (11%)", () => {
    expect(INSS_RATE_PERCENT).toBe(11);
  });
});

/**
 * Fórmula v2 (decisão de 23/10/2026, arquitetura §1.9): a taxa é o % do plano sobre
 * o valor do freelancer, por fora. R$ 100,00 a 10% → 100,00 + 10,00 + 1,85 + 3,00
 * = R$ 114,85. A API manda `feeBasis` e `lockedPlanFeePercent` na lista (PR #614).
 */
describe("computeVacancyMoney — fórmula v2 (taxa sobre o valor do freelancer)", () => {
  const net = {
    payment: 11485,
    fixedFeeInCents: 185,
    repasseLiquidoInCents: 10000,
    providerTakeInCents: 10000,
    taxaServicoInCents: 1000,
    platformMarginInCents: 1000,
    seguroInCents: 300,
    inssInCents: 1100,
    subscriptionDiscountInCents: 0,
    feeBasis: "NET" as const,
    lockedPlanFeePercent: 10,
  };

  it("NET: taxa 10,00, sem desconto, reconcilia 114,85", () => {
    const m = computeVacancyMoney(net);
    expect(m.feeBasis).toBe("NET");
    expect(m.intermediationLabel).toBe("Taxa de serviço (10% do valor do freelancer)");
    expect(m.intermediationCents).toBe(1000);
    expect(m.discountCents).toBe(0);
    expect(m.residuoCents).toBe(1000 + 185);
    expect(m.reconciles).toBe(true);
    expect(m.intermediationCents! + m.pixCents! + m.seguroCents! + m.repasseCents).toBe(11485);
  });

  it('NET com desconto vindo por engano: sem "(plano: −…)" (a v2 não tem desconto)', () => {
    expect(computeVacancyMoney({ ...net, subscriptionDiscountInCents: 500 }).discountCents).toBe(0);
  });

  it("NET sem o percentual: o rótulo diz a base, sem inventar número", () => {
    expect(computeVacancyMoney({ ...net, lockedPlanFeePercent: null }).intermediationLabel).toBe(
      "Taxa de serviço (sobre o valor do freelancer)",
    );
  });

  it("GROSS ou API sem o campo: o rótulo de hoje, com o desconto do plano", () => {
    const gross = computeVacancyMoney({ ...net, feeBasis: "GROSS", subscriptionDiscountInCents: 500 });
    expect(gross.feeBasis).toBe("GROSS");
    expect(gross.intermediationLabel).toBe("Taxa de serviço");
    expect(gross.discountCents).toBe(500);
    const old = computeVacancyMoney({ payment: 15000, platformFeeInCents: 3000 });
    expect(old.feeBasis).toBe("GROSS");
    expect(old.intermediationLabel).toBe("Taxa de serviço");
  });
});

describe("computeVacancyMoney — Taxa Freela (planos novos)", () => {
  // Vaga de R$ 150,00 do freelancer: taxa fixa 14,90 + Pix 1,85 + seguro 3,00.
  const base = {
    payment: 16975,
    repasseLiquidoInCents: 15000,
    inssInCents: 1650,
    taxaServicoInCents: 1490,
    extraJobFeeInCents: 1490,
    fixedFeeInCents: 185,
    seguroInCents: 300,
    feeBasis: "NET" as const,
    lockedPlanFeePercent: 0,
  };
  const fee = { kind: "FIXED", label: "Taxa Freela", amountInCents: 1490, state: "NO_QUOTA" };

  it("vaga FIXED mostra 'Taxa Freela' em reais, numa linha só e sem porcentagem", () => {
    const m = computeVacancyMoney({ ...base, contractor: { fee } });
    expect(m.intermediationLabel).toBe("Taxa Freela");
    expect(m.intermediationCents).toBe(1490);
    expect(m.extraJobFeeCents).toBe(0);
    expect(m.residuoCents).toBe(1675);
    expect(m.reconciles).toBe(true);
  });

  it("dentro da cota: a taxa é zero", () => {
    const m = computeVacancyMoney({
      ...base,
      payment: 15485,
      taxaServicoInCents: 0,
      extraJobFeeInCents: 0,
      contractor: { fee: { ...fee, amountInCents: 0, state: "INCLUDED" } },
    });
    expect(m.intermediationLabel).toBe("Taxa Freela");
    expect(m.intermediationCents).toBe(0);
  });

  it("tipo desconhecido usa o nome que veio; sem nome, 'Taxa Freela'", () => {
    expect(
      computeVacancyMoney({ ...base, contractor: { fee: { ...fee, kind: "OUTRA", label: "Taxa nova" } } })
        .intermediationLabel,
    ).toBe("Taxa nova");
    expect(
      computeVacancyMoney({ ...base, contractor: { fee: { amountInCents: 1490 } } }).intermediationLabel,
    ).toBe("Taxa Freela");
  });

  it("sem o bloco (ou fora do formato): a taxa fixa sai em reais, sem '0%'", () => {
    for (const contractor of [undefined, null, {}, { fee: null }, { fee: { label: "x" } }]) {
      const m = computeVacancyMoney({ ...base, contractor });
      expect(m.intermediationLabel).toBe("Taxa Freela");
      expect(m.intermediationCents).toBe(1490);
      expect(m.extraJobFeeCents).toBe(0);
      expect(m.residuoCents).toBe(1675);
      expect(m.reconciles).toBe(true);
    }
  });

  it("feeKind FIXED sem o bloco, dentro da cota: Taxa Freela de R$ 0,00, sem '0%'", () => {
    const m = computeVacancyMoney({ ...base, feeKind: "FIXED", payment: 15485, taxaServicoInCents: 0, extraJobFeeInCents: 0 });
    expect(m.intermediationLabel).toBe("Taxa Freela");
    expect(m.intermediationCents).toBe(0);
    expect(m.extraJobFeeCents).toBe(0);
  });

  it("empresa antiga na semana sem taxa e acima da cota (extra de R$ 10,00): a conta de hoje", () => {
    const m = computeVacancyMoney({ ...base, payment: 16485, taxaServicoInCents: 1000, extraJobFeeInCents: 1000 });
    expect(m.intermediationLabel).toBe("Taxa de serviço (0% do valor do freelancer)");
    expect(m.intermediationCents).toBe(0);
    expect(m.extraJobFeeCents).toBe(1000);
  });
});

describe("computeVacancyMoney — Taxa Freela: o resto da conta segue o bloco", () => {
  const base = {
    payment: 16975,
    repasseLiquidoInCents: 15000,
    inssInCents: 1650,
    taxaServicoInCents: 1490,
    extraJobFeeInCents: 1490,
    fixedFeeInCents: 185,
    seguroInCents: 300,
    feeBasis: "NET" as const,
    lockedPlanFeePercent: 0,
  };
  const fee = { kind: "FIXED", label: "Taxa Freela", amountInCents: 1490, state: "NO_QUOTA" };

  it("lê o `fee` solto, como as listas do Admin mandam", () => {
    const m = computeVacancyMoney({ ...base, fee });
    expect(m.intermediationLabel).toBe("Taxa Freela");
    expect(m.intermediationCents).toBe(1490);
    expect(m.taxaServicoCents).toBe(1490);
    expect(m.extraJobFeeCents).toBe(0);
    expect(m.reconciles).toBe(true);
  });

  it("taxa devolvida com o preço mantido: taxa zero, a devolvida à parte e a conta fecha", () => {
    const m = computeVacancyMoney({ ...base, fee: { ...fee, amountInCents: 0, state: "RETURNED" } });
    expect(m.intermediationCents).toBe(0);
    expect(m.taxaServicoCents).toBe(0);
    expect(m.feeReturnedCents).toBe(1490);
    expect(m.residuoCents).toBe(185);
    expect(m.reconciles).toBe(true);
    expect(m.intermediationCents! + m.feeReturnedCents + m.pixCents! + m.seguroCents! + m.repasseCents).toBe(16975);
  });

  it("taxa zero sem ser devolução, com o valor ainda no total: avisa que não fecha", () => {
    const m = computeVacancyMoney({ ...base, fee: { ...fee, amountInCents: 0, state: "INCLUDED" } });
    expect(m.residuoCents).toBe(185);
    expect(m.feeReturnedCents).toBe(0);
    expect(m.reconciles).toBe(false);
  });

  it("sem o bloco, nada é devolvido", () => {
    expect(computeVacancyMoney(base).feeReturnedCents).toBe(0);
  });
});
