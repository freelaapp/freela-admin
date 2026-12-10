import { describe, expect, it } from "vitest";
import type { FinanceBlock } from "../infrastructure/admin-api";
import { buildFinanceBlockView, formatSignedTotal } from "./finance-breakdown-presentation";

const nbsp = (s: string) => s.replace(/ /g, " ");

const ENTRADAS: FinanceBlock = {
  totalCents: 843018,
  totalLabel: "Entradas",
  note: "Tudo que as empresas pagaram no período.",
  lines: [
    { key: "pix_pago", label: "Pix pago pela empresa", cents: 108039, count: 9, help: "a" },
    { key: "pix_devolvido", label: "Pix pago e depois devolvido", cents: 82295, count: 6, help: "b" },
    { key: "carteira", label: "Pago com o saldo da carteira", cents: 120880, count: 8, help: "c" },
    { key: "cartao", label: "Pago no cartão", cents: 0, count: 0, help: "d" },
    { key: "fatura_pix", label: "Faturas pagas por Pix", cents: 531804, count: 5, help: "e" },
    { key: "fatura_manual", label: "Faturas pagas por fora", cents: 0, count: 0, help: "f" },
  ],
  outside: [],
};

describe("buildFinanceBlockView", () => {
  it("esconde as linhas zeradas, põe o sinal e a quantidade com a palavra certa", () => {
    const v = buildFinanceBlockView("entradas", ENTRADAS);
    expect(v.rows.map((r) => r.key)).toEqual(["pix_pago", "pix_devolvido", "carteira", "fatura_pix"]);
    expect(nbsp(v.rows[0].amount)).toBe("+ R$ 1.080,39");
    expect(v.rows[0].countText).toBe("9 pagamentos");
    expect(v.rows[3].countText).toBe("5 faturas");
    expect(nbsp(v.total)).toBe("R$ 8.430,18");
    expect(v.checkOk).toBe(true);
  });

  it("linha negativa sai com menos e em tom de saída; total negativo também", () => {
    const v = buildFinanceBlockView("liquido", {
      totalCents: -6592,
      totalLabel: "Líquido no período",
      note: null,
      lines: [
        { key: "entradas", label: "Entradas", cents: 843018, count: 28, help: "" },
        { key: "saidas", label: "Saídas", cents: -767315, count: 61, help: "" },
        { key: "estornos", label: "Estornos", cents: -82295, count: 6, help: "" },
      ],
      outside: [],
    });
    expect(nbsp(v.rows[1].amount)).toBe("− R$ 7.673,15");
    expect(v.rows[1].tone).toBe("minus");
    expect(v.rows[1].countText).toBe("61 transações");
    expect(nbsp(v.total)).toBe("− R$ 65,92");
    expect(v.totalNegative).toBe(true);
    expect(v.checkOk).toBe(true);
  });

  it("linha que dá sentido à conta aparece mesmo zerada (o líquido no começo da ponte)", () => {
    const v = buildFinanceBlockView("caixaWoovi", {
      totalCents: 0,
      totalLabel: "Caixa da Woovi no período",
      note: null,
      lines: [
        { key: "liquido", label: "Líquido no período", cents: 0, count: null, help: "" },
        { key: "depositos", label: "Depósitos", cents: 0, count: 0, help: "" },
      ],
      outside: [],
    });
    expect(v.rows.map((r) => r.key)).toEqual(["liquido"]);
    expect(v.rows[0].countText).toBeNull();
  });

  it("fora da conta: sem sinal e sem cor de saída", () => {
    const v = buildFinanceBlockView("saidas", {
      totalCents: 767315,
      totalLabel: "Saídas",
      note: null,
      lines: [{ key: "repasses", label: "Repasses", cents: 767315, count: 61, help: "" }],
      outside: [{ key: "pago_por_fora", label: "Pago por fora", cents: 49800, count: 3, help: "" }],
    });
    expect(nbsp(v.outside[0].amount)).toBe("R$ 498,00");
    expect(v.outside[0].tone).toBe("neutral");
    expect(v.outside[0].countText).toBe("3 repasses");
  });

  it("com a linha de diferença, a frase avisa para atualizar", () => {
    const v = buildFinanceBlockView("entradas", {
      ...ENTRADAS,
      lines: [...ENTRADAS.lines.slice(0, 5), { key: "diferenca", label: "Diferença de leitura", cents: 0, count: null, help: "" }],
    });
    expect(v.checkOk).toBe(false);
    expect(v.check).toMatch(/Atualize a tela/);
  });

  it("formatSignedTotal: positivo sem sinal, negativo com o menos tipográfico", () => {
    expect(nbsp(formatSignedTotal(68073))).toBe("R$ 680,73");
    expect(nbsp(formatSignedTotal(-6592))).toBe("− R$ 65,92");
  });
});
