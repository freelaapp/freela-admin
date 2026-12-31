import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ContractorReportResult, ContractorReportRow } from "./admin-api";

// Captura tudo que o gerador escreve no PDF: o teste confere o TEXTO das
// células (o que o cliente lê e soma), não a renderização.
const { textCalls } = vi.hoisted(() => ({
  textCalls: [] as { text: string; x: number; y: number }[],
}));

vi.mock("jspdf", () => {
  class FakeJsPDF {
    text(text: string, x: number, y: number) {
      textCalls.push({ text, x, y });
    }
    setFontSize() {}
    setFont() {}
    setTextColor() {}
    setFillColor() {}
    setDrawColor() {}
    setLineWidth() {}
    rect() {}
    line() {}
    addPage() {}
    setPage() {}
    getNumberOfPages() {
      return 1;
    }
    getTextWidth() {
      return 0;
    }
    save() {}
  }
  return { jsPDF: FakeJsPDF };
});

import { generateContractorReportPdf } from "./contractor-report-pdf";
import { isGrossUpInss } from "../domain/vacancy-money";

// Posição x (borda direita) das colunas numéricas do layout LEGADO: COLS[i].x + w − 1.
const X_REPASSE = 174 + 34 - 1;
const X_TAXA = 208 + 30 - 1;
const X_PAGO = 238 + 47 - 1;

const cents = (s: string) => {
  const n = s.replace(/[^\d,]/g, "").replace(",", ".");
  return n ? Math.round(parseFloat(n) * 100) : null;
};

/** Linhas (dados + TOTAIS) com as 3 colunas numéricas lidas de volta em centavos (layout legado). */
function numericRows() {
  const byY = new Map<number, Map<number, string>>();
  for (const c of textCalls) {
    if (!byY.has(c.y)) byY.set(c.y, new Map());
    byY.get(c.y)!.set(c.x, c.text);
  }
  return [...byY.values()]
    // cabeçalho da tabela (repetido a cada página) também cai nessas colunas
    .filter((m) => m.has(X_PAGO) && m.get(X_PAGO) !== "Valor pago")
    // As sub-linhas do estorno ("Valor total …" e "Estorno - …") também acabam nessa borda.
    .filter((m) => !/^(Valor total|Estorno -)/.test(m.get(X_PAGO)!))
    .map((m) => ({
      repasse: cents(m.get(X_REPASSE) ?? ""),
      taxa: cents(m.get(X_TAXA) ?? ""),
      pago: cents(m.get(X_PAGO) ?? ""),
      pagoText: m.get(X_PAGO) ?? "",
    }));
}

const allText = () => textCalls.map((c) => c.text).join("\n");

function makeContractor(): ContractorReportResult["contractor"] {
  return {
    id: "contractor-1",
    companyName: "Coco Bambu Jundiaí",
    cnpj: "12.345.678/0001-90",
    contactName: "Sheilla",
    contactEmail: "sheilla@example.com",
    contactPhone: "11999999999",
    city: "Jundiaí",
    uf: "SP",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeRow(overrides: Partial<ContractorReportRow> = {}): ContractorReportRow {
  return {
    vacancy_id: "vaga-1",
    title: "Garçom",
    vacancy_service: "garcom",
    vacancy_status: "COMPLETED",
    date: "2026-08-20",
    start_time: null,
    end_time: null,
    created_at: "2026-08-15T12:00:00.000Z",
    base_amount_in_cents: 14700,
    freelancer_amount_in_cents: 11760,
    platform_fee_in_cents: 2940,
    taxa_servico_in_cents: null,
    seguro_in_cents: null,
    total_freelance_in_cents: null,
    inss_in_cents: null,
    repasse_liquido_in_cents: null,
    provides_meal: null,
    contractor_payment: { status: "COMPLETED", value: 14885 },
    wallet_refund_in_cents: 0,
    candidacy_id: "cand-1",
    candidacy_status: "ACCEPTED",
    freelancer_name: "Maria Silva",
    freelancer_email: "maria@example.com",
    freelancer_phone: "11999999999",
    freelancer_cpf_casa: "12345678909",
    candidacy_role: "garcom",
    repasse: {
      amount: 11760,
      status: "COMPLETED",
      pixKey: null,
      pixKeyType: null,
      confirmedAt: "2026-08-20T20:00:00.000Z",
    },
    ...overrides,
  };
}

describe("generateContractorReportPdf", () => {
  beforeEach(() => {
    textCalls.length = 0;
  });

  it("gera o PDF (layout legado, 3 colunas) sem lançar, para linhas sem decomposição", () => {
    const result: ContractorReportResult = {
      contractor: makeContractor(),
      range: { from: null, to: null },
      rows: [makeRow()],
    };

    expect(() => generateContractorReportPdf(result)).not.toThrow();
  });

  it("gera o PDF (layout com decomposição) sem lançar, quando alguma vaga tem os 5 campos, e a taxa reconcilia com pix+seguro+repasse", () => {
    const result: ContractorReportResult = {
      contractor: makeContractor(),
      range: { from: null, to: null },
      rows: [
        makeRow({
          taxa_servico_in_cents: 2940,
          seguro_in_cents: 300,
          total_freelance_in_cents: 11275,
          inss_in_cents: 1240,
          repasse_liquido_in_cents: 10035,
          contractor_payment: { status: "COMPLETED", value: 13460 },
          repasse: {
            amount: 10035,
            status: "COMPLETED",
            pixKey: null,
            pixKeyType: null,
            confirmedAt: "2026-08-20T20:00:00.000Z",
          },
        }),
      ],
    };

    // Reconciliação do modelo (spec 2026-09-02, R$147 empresa):
    // taxaServico(2940) + pix(185) + seguro(300) + repasseLiquido(10035) = 13460 (você paga).
    expect(2940 + 185 + 300 + 10035).toBe(13460);

    expect(() => generateContractorReportPdf(result)).not.toThrow();
  });

  it("gera o PDF sem lançar num relatório MISTO (vaga legada + vaga com decomposição)", () => {
    const result: ContractorReportResult = {
      contractor: makeContractor(),
      range: { from: null, to: null },
      rows: [
        makeRow({ vacancy_id: "vaga-legada" }),
        makeRow({
          vacancy_id: "vaga-nova",
          candidacy_id: "cand-2",
          freelancer_name: "João",
          taxa_servico_in_cents: 2940,
          seguro_in_cents: 300,
          total_freelance_in_cents: 11275,
          inss_in_cents: 1240,
          repasse_liquido_in_cents: 10035,
          contractor_payment: { status: "COMPLETED", value: 13460 },
          repasse: {
            amount: 10035,
            status: "COMPLETED",
            pixKey: null,
            pixKeyType: null,
            confirmedAt: "2026-08-20T20:00:00.000Z",
          },
        }),
      ],
    };

    expect(() => generateContractorReportPdf(result)).not.toThrow();
  });

  it("gera o PDF sem lançar com uma lista vazia de contratações", () => {
    const result: ContractorReportResult = {
      contractor: makeContractor(),
      range: { from: null, to: null },
      rows: [],
    };

    expect(() => generateContractorReportPdf(result)).not.toThrow();
  });
});

const contractor: ContractorReportResult["contractor"] = {
  id: "ct-1",
  companyName: "COCO BAMBU OSASCO",
  cnpj: null,
  contactName: "Gerente",
  contactEmail: null,
  contactPhone: null,
  city: "Osasco",
  uf: "SP",
  createdAt: "2026-06-10T00:00:00.000Z",
};

function row(over: Partial<ContractorReportRow>): ContractorReportRow {
  return {
    vacancy_id: "v1",
    title: "Garçom",
    vacancy_service: "garcom",
    vacancy_status: "CLOSED",
    date: "2026-08-11",
    start_time: null,
    end_time: null,
    created_at: "2026-08-01T00:00:00.000Z",
    base_amount_in_cents: 12600,
    freelancer_amount_in_cents: 10080,
    platform_fee_in_cents: 2520,
    // Layout legado (sem decomposição) — as vagas destes testes são anteriores
    // ao modelo novo (spec 2026-09-02).
    taxa_servico_in_cents: null,
    seguro_in_cents: null,
    total_freelance_in_cents: null,
    inss_in_cents: null,
    repasse_liquido_in_cents: null,
    provides_meal: null,
    contractor_payment: { status: "COMPLETED", value: 12155 },
    wallet_refund_in_cents: 0,
    candidacy_id: "c1",
    candidacy_status: "ACCEPTED",
    freelancer_name: "Ana",
    freelancer_email: null,
    freelancer_phone: null,
    freelancer_cpf_casa: null,
    candidacy_role: "Garçom",
    repasse: { amount: 10080, status: "COMPLETED", pixKey: null, pixKeyType: null, confirmedAt: null },
    ...over,
  };
}

describe("generateContractorReportPdf — estorno à carteira", () => {
  beforeEach(() => {
    textCalls.length = 0;
  });

  it(`"Valor pago" sai líquido do estorno e repasse + taxa = valor pago em cada linha e nos totais`, () => {
    // Coco Bambu Osasco: corte por atraso devolve R$ 5,60 à carteira; R$ 4,48
    // saem do freelancer (repasse 96,32) e R$ 1,12 da nossa taxa.
    generateContractorReportPdf({
      contractor,
      range: { from: null, to: null },
      rows: [
        row({
          vacancy_id: "v1",
          date: "2026-08-11",
          wallet_refund_in_cents: 560,
          repasse: { amount: 9632, status: "COMPLETED", pixKey: null, pixKeyType: null, confirmedAt: null },
        }),
        row({ vacancy_id: "v2", date: "2026-08-12", candidacy_id: "c2", freelancer_name: "Bia" }),
      ],
    });

    const rows = numericRows();
    expect(rows).toHaveLength(3); // 2 vagas + TOTAIS
    for (const r of rows) {
      expect(r.repasse! + r.taxa!).toBe(r.pago);
    }

    const [v1, v2, totais] = rows;
    expect(v1.pagoText).toBe("R$ 115,95†"); // 121,55 − 5,60, marcado
    expect(v1.taxa).toBe(1963); // 115,95 − 96,32
    expect(v2.pagoText).toBe("R$ 121,55"); // sem estorno, sem marcador
    expect(v2.taxa).toBe(2075);
    expect(totais.pago).toBe(11595 + 12155);
    expect(totais.repasse).toBe(9632 + 10080);
    expect(totais.taxa).toBe(1963 + 2075);

    const text = allText();
    expect(text).toContain("† Valor pago líquido de R$ 5,60 estornados à carteira (corte por atraso/ajuste).");
    expect(text).toContain("Taxa = valor pago líquido de estornos - repasse");
  });

  it("sem estorno (ou campo ausente, API antiga): sem marcador † e sem rodapé de estorno", () => {
    const semCampo = row({}) as Partial<ContractorReportRow>;
    delete semCampo.wallet_refund_in_cents;
    generateContractorReportPdf({
      contractor,
      range: { from: null, to: null },
      rows: [semCampo as ContractorReportRow, row({ vacancy_id: "v2", wallet_refund_in_cents: null })],
    });

    const rows = numericRows();
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(r.repasse! + r.taxa!).toBe(r.pago);
    expect(rows[0].pagoText).toBe("R$ 121,55");
    expect(rows[2].pago).toBe(12155 * 2);
    expect(allText()).not.toContain("†");
  });

  it(`estorno só desconta de pagamento LIQUIDADO: cobrança pendente continua sem "Valor pago"`, () => {
    generateContractorReportPdf({
      contractor,
      range: { from: null, to: null },
      rows: [row({ contractor_payment: { status: "PENDING", value: 12155 }, wallet_refund_in_cents: 560 })],
    });

    const rows = numericRows();
    expect(rows[0].pagoText).toBe("—");
    expect(rows[0].taxa).toBeNull();
    expect(rows[rows.length - 1].pago).toBe(0); // TOTAIS
    expect(allText()).not.toContain("†");
  });

  // A fonte padrão do jsPDF (WinAnsi) não tem o sinal de menos U+2212: no PDF do
  // Coco Bambu Osasco (25/08) a legenda saiu como `Taxa = valor pago " repasse`.
  it("legenda e células não usam glifos fora da fonte padrão", () => {
    textCalls.length = 0;
    generateContractorReportPdf({
      contractor,
      range: { from: null, to: null },
      rows: [row({ wallet_refund_in_cents: 245 })],
    });
    const todos = allText();
    expect(todos).not.toMatch(/[−]/);
    expect(todos).toMatch(/Taxa = valor pago l[ií]quido de estornos - repasse/);
  });
});

/**
 * Modelo "INSS por fora" (dono, 05-07/09/2026): o INSS NÃO é descontado de nada nem
 * retido pela plataforma — o contratante recolhe à parte. A legenda antiga dizia o
 * oposto ("descontado do total… e retido"), o mesmo texto proibido no web.
 */
describe("generateContractorReportPdf — legenda do INSS (por fora)", () => {
  beforeEach(() => {
    textCalls.length = 0;
  });

  it("no layout com decomposição a legenda diz que o INSS é à parte, e nunca 'descontado'/'retido'", () => {
    const row = {
      vacancy_id: "v-dec",
      title: "Garçom",
      vacancy_service: "garcom",
      vacancy_status: "CLOSED",
      date: "2026-09-08",
      start_time: null,
      end_time: null,
      created_at: "2026-09-01T00:00:00Z",
      base_amount_in_cents: 15606,
      freelancer_amount_in_cents: 12484,
      platform_fee_in_cents: 3122,
      taxa_servico_in_cents: 3121,
      seguro_in_cents: 300,
      total_freelance_in_cents: 12000,
      inss_in_cents: 1320,
      repasse_liquido_in_cents: 12000,
      provides_meal: null,
      contractor_payment: { status: "COMPLETED", value: 15606 },
      candidacy_id: "c1",
      candidacy_status: "ACCEPTED",
      freelancer_name: "Ana",
      freelancer_email: null,
      freelancer_phone: null,
      freelancer_cpf_casa: null,
      candidacy_role: null,
      repasse: { amount: 12000, status: "COMPLETED", pixKey: null, pixKeyType: null },
    } as unknown as ContractorReportRow;

    generateContractorReportPdf({
      contractor: {
        companyName: "Bar X",
        contactName: null,
        contactPhone: null,
        city: null,
        uf: null,
        createdAt: "2026-01-01T00:00:00Z",
      },
      rows: [row],
    } as unknown as ContractorReportResult);

    const legenda = textCalls.map((c) => c.text).find((t) => t.includes("INSS:"));
    expect(legenda).toBeDefined();
    expect(legenda).toMatch(/À PARTE/);
    expect(legenda).toMatch(/não sai do repasse/);
    expect(legenda).not.toMatch(/descontad|retid|retém/i);
    // INSS gravado = 11% do repasse (1320 de 12000): a legenda de hoje.
    expect(legenda).toContain("INSS: 11% do repasse,");
  });

  it("INSS pela conta inversa (17/11/2026): a legenda diz 11% do bruto (repasse ÷ 0,89)", () => {
    const row = {
      vacancy_id: "v-gu",
      title: "Garçom",
      vacancy_service: "garcom",
      vacancy_status: "CLOSED",
      date: "2026-11-20",
      start_time: null,
      end_time: null,
      created_at: "2026-11-18T00:00:00Z",
      base_amount_in_cents: 14785,
      freelancer_amount_in_cents: 13000,
      platform_fee_in_cents: 1300,
      taxa_servico_in_cents: 1300,
      seguro_in_cents: 300,
      total_freelance_in_cents: 13000,
      inss_in_cents: 1607, // 130 ÷ 0,89 = 146,07 → 16,07
      repasse_liquido_in_cents: 13000,
      provides_meal: null,
      contractor_payment: { status: "COMPLETED", value: 14785 },
      candidacy_id: "c2",
      candidacy_status: "ACCEPTED",
      freelancer_name: "Bia",
      freelancer_email: null,
      freelancer_phone: null,
      freelancer_cpf_casa: null,
      candidacy_role: null,
      repasse: { amount: 13000, status: "COMPLETED", pixKey: null, pixKeyType: null },
    } as unknown as ContractorReportRow;

    generateContractorReportPdf({
      contractor: {
        companyName: "Bar X",
        contactName: null,
        contactPhone: null,
        city: null,
        uf: null,
        createdAt: "2026-01-01T00:00:00Z",
      },
      rows: [row],
    } as unknown as ContractorReportResult);

    const legenda = textCalls.map((c) => c.text).find((t) => t.includes("INSS:"));
    expect(legenda).toContain("INSS: 11% do bruto (repasse ÷ 0,89),");
    expect(legenda).not.toMatch(/descontad|retid|retém/i);
  });
});

describe("isGrossUpInss (admin, espelho da API)", () => {
  it("lê a conta inversa do dado gravado e não confunde o modelo de 02–07/09", () => {
    expect(isGrossUpInss(13000, 1607)).toBe(true);
    expect(isGrossUpInss(13000, 1430)).toBe(false);
    expect(isGrossUpInss(11275, 1240)).toBe(false);
    expect(isGrossUpInss(null, 1607)).toBe(false);
    expect(isGrossUpInss(13000, 0)).toBe(false);
  });
});
