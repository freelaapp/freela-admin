import { describe, expect, it } from "vitest";
import { canAdjustQuota, quotaCell, quotaSummary, cycleView } from "./subscription-quota-presentation";

const gr = (used: number) => ({
  periodYm: "2026-10",
  limit: 30,
  used,
  remaining: Math.max(0, 30 - used),
  overQuota: "CONTACT_SALES" as const,
});
const semLimite = {
  periodYm: "2026-10",
  limit: null,
  used: 4,
  remaining: null,
  overQuota: null,
};

describe("cota do mês na tela de Assinaturas", () => {
  it('Grátis e Vip (sem limite): nunca "null de null"', () => {
    expect(quotaSummary(semLimite)).toBe("Sem limite · 4 no mês");
    expect(quotaCell(semLimite)).toEqual({ text: "4", flag: null });
    expect(canAdjustQuota(semLimite)).toBe(false);
  });

  it("Premium: usadas de 30 e quanto resta", () => {
    expect(quotaSummary(gr(12))).toBe("12 de 30 usadas · restam 18");
    expect(quotaCell(gr(12))).toEqual({ text: "12 de 30", flag: null });
    expect(canAdjustQuota(gr(12))).toBe(true);
  });

  it("perto do limite avisa; no limite fica vermelho", () => {
    expect(quotaCell(gr(27)).flag).toEqual({
      label: "faltam 3",
      variant: "warning",
    });
    expect(quotaCell(gr(30)).flag).toEqual({
      label: "no limite",
      variant: "destructive",
    });
  });

  it("sem dado (API antiga ou falha): traço e sem ajuste", () => {
    expect(quotaSummary(null)).toBe("—");
    expect(quotaCell(undefined)).toEqual({ text: "—", flag: null });
    expect(canAdjustQuota(null)).toBe(false);
  });
});

const cycle = { label: "11 de 15 contratações efetivadas neste ciclo" } as never;
const monthQuota = { periodYm: "202612", limit: 15, used: 13, remaining: 2 };

describe("cycleView — contador da tabela nova", () => {
  it("resposta antiga: o contador por mês de hoje", () => {
    expect(cycleView({}, monthQuota)).toEqual({ kind: "legacy" });
    expect(cycleView(undefined, null)).toEqual({ kind: "legacy" });
  });

  it("com o ciclo: o texto pronto da API", () => {
    expect(cycleView({ priceTable: "nova_v2" }, { ...monthQuota, cycle })).toEqual({ kind: "cycle", cycle });
  });

  it("empresa nova sem o ciclo: não carregou, nunca o número do mês", () => {
    expect(cycleView({ priceTable: "nova_v2" }, monthQuota)).toEqual({ kind: "missing" });
    expect(cycleView({ priceTable: "nova_v2" }, null)).toEqual({ kind: "missing" });
  });
});
