import { describe, expect, it } from "vitest";
import {
  LEGACY_TABLE_LABEL,
  isNovaStore,
  planName,
  priceTableLabel,
  readOfferFields,
} from "./plan-display";

const DISPLAY = {
  name: "Premium 15",
  priceLabel: "R$ 149,90 a cada 30 dias",
  quotaLabel: "15 contratações efetivadas por ciclo, por loja",
  feeLabel: "Sem taxa dentro da cota; acima dela, R$ 14,90 por contratação efetivada",
  footnote: "Toda contratação tem mais R$ 4,85.",
};

const CYCLE = {
  startsAt: "2026-12-28T09:00:00.000Z",
  endsAt: "2027-01-27T09:00:00.000Z",
  included: 15,
  effective: 11,
  upcoming: 2,
  extrasCharged: 1,
  extrasChargedInCents: 1490,
  label: "11 de 15 contratações efetivadas neste ciclo",
  detail: "Renova em 27/01 · 2 a realizar",
  extrasLabel: "1 extra cobrada (R$ 14,90)",
  calc: "Conta: serviços concluídos e confirmados.",
  suggestion: null,
};

describe("tabela da empresa", () => {
  it("campo ausente = 'Tabela antiga (2025)'", () => {
    expect(LEGACY_TABLE_LABEL).toBe("Tabela antiga (2025)");
    expect(priceTableLabel({})).toBe("Tabela antiga (2025)");
    expect(priceTableLabel(null)).toBe("Tabela antiga (2025)");
    expect(isNovaStore({})).toBe(false);
  });

  it("legada_2025 é antiga, mesmo se vier com bloco a mais", () => {
    expect(isNovaStore({ priceTable: "legada_2025", display: DISPLAY })).toBe(false);
    expect(priceTableLabel({ priceTable: "legada_2025" })).toBe("Tabela antiga (2025)");
  });

  it("loja nova: o rótulo vem da API; sem ele, 'Tabela nova'", () => {
    expect(priceTableLabel({ priceTable: "nova_v2", priceTableLabel: "Tabela nova" })).toBe("Tabela nova");
    expect(priceTableLabel({ priceTable: "nova_v2" })).toBe("Tabela nova");
    expect(isNovaStore({ publicPlanCode: "PREMIUM_15" })).toBe(true);
    expect(isNovaStore({ display: DISPLAY })).toBe(true);
  });
});

describe("planName", () => {
  it("o nome da API vale mais que o do painel", () => {
    expect(planName("ENTERPRISE", { display: DISPLAY })).toBe("Premium 15");
  });

  it("sem display, o rótulo de hoje; depois o name; por último o código como veio", () => {
    expect(planName("ENTERPRISE")).toBe("Premium");
    expect(planName("FREE", { name: "Gratuito" })).toBe("Grátis");
    expect(planName("PREMIUM_30", { name: "Premium 30" })).toBe("Premium 30");
    expect(planName("PREMIUM_99")).toBe("PREMIUM_99");
    expect(planName("toString")).toBe("toString");
  });
});

describe("readOfferFields: valida só os blocos novos", () => {
  it("resposta antiga volta a mesma, sem campo criado", () => {
    const row = { storeId: "s1", planCode: "FREE", quota: { used: 2, limit: null } };
    expect(readOfferFields(row)).toBe(row);
    expect(Object.keys(row)).toEqual(["storeId", "planCode", "quota"]);
  });

  it("blocos certos passam inteiros", () => {
    const row = {
      priceTable: "nova_v2",
      publicPlanCode: "PREMIUM_15",
      display: DISPLAY,
      quota: { used: 11, cycle: CYCLE },
    };
    expect(readOfferFields(row)).toEqual(row);
  });

  it("bloco fora do formato sai, e o resto da linha fica", () => {
    const read = readOfferFields({
      storeId: "s1",
      priceTable: 7,
      display: { priceLabel: "sem nome" },
      quota: { used: 1, cycle: { label: 3 } },
    } as Record<string, unknown>);
    expect(read).toEqual({ storeId: "s1", quota: { used: 1 } });
  });
});
