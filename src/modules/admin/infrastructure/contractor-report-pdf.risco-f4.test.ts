import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ContractorReportResult, ContractorReportRow } from "./admin-api";

/**
 * Risco trabalhista, F4 (ruling do dono de 25/11): no relatório da empresa, o CPF do freelancer com a
 * conta excluída CONTINUA aparecendo e só a chave Pix sai mascarada. Com `HIRING_RECORDS_ENABLED`, a
 * API manda a `repasse.pixKey` da linha `DELETED` mascarada ("123******01") e o CPF em
 * `freelancer_cpf`. A coluna CPF (layout legado) nunca mostra a Pix mascarada como CPF. Sem `*` na
 * Pix (chave desligada), a coluna é a de sempre, mesmo quando `freelancer_cpf` vem diferente.
 */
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

/** Coluna CPF do layout legado: `COLS[1].x`, alinhada à esquerda. */
const X_CPF = 76;

/** O texto da coluna CPF de cada linha de dados, na ordem (sem o cabeçalho). */
const cpfCells = () =>
  textCalls.filter((c) => c.x === X_CPF && c.text !== "CPF").map((c) => c.text);

const allText = () => textCalls.map((c) => c.text).join("\n");

const contractor: ContractorReportResult["contractor"] = {
  id: "ct-1",
  companyName: "Bar do Zé",
  cnpj: null,
  contactName: "Gerente",
  contactEmail: null,
  contactPhone: null,
  city: "Jundiaí",
  uf: "SP",
  createdAt: "2026-06-10T00:00:00.000Z",
};

/** Linha do layout legado (sem decomposição): é o único em que a coluna CPF existe. */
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

const pix = (pixKey: string | null, pixKeyType: string | null) => ({
  amount: 10080,
  status: "COMPLETED",
  pixKey,
  pixKeyType,
  confirmedAt: null,
});

function gerar(rows: ContractorReportRow[]) {
  generateContractorReportPdf({ contractor, range: { from: null, to: null }, rows });
}

describe("generateContractorReportPdf: CPF do freelancer excluído (F4, ruling de 25/11)", () => {
  beforeEach(() => {
    textCalls.length = 0;
  });

  it("Pix do tipo CPF mascarada: a coluna mostra o CPF que a API manda em freelancer_cpf", () => {
    gerar([
      row({
        // Conta excluída: o CPF do Freela em Casa foi zerado na exclusão.
        freelancer_cpf_casa: null,
        freelancer_cpf: "12345678909",
        repasse: pix("123******09", "CPF"),
      }),
    ]);

    expect(cpfCells()).toEqual(["123.456.789-09"]);
    expect(allText()).not.toContain("123******09");
  });

  it("Pix mascarada e sem CPF nenhum na linha: a coluna mostra \"—\", nunca a Pix mascarada", () => {
    gerar([
      row({ freelancer_cpf_casa: null, freelancer_cpf: null, repasse: pix("123******01", "cpf") }),
      // API anterior ao campo: `freelancer_cpf` ausente.
      row({ vacancy_id: "v2", candidacy_id: "c2", freelancer_name: "Bia", repasse: pix("987******00", "CPF") }),
    ]);

    expect(cpfCells()).toEqual(["—", "—"]);
    // A legenda tem um "*" próprio ("* repasse ainda não confirmado"); a Pix mascarada, não.
    expect(allText()).not.toContain("******");
  });

  it("CPF do Freela em Casa presente: continua na frente, com ou sem Pix mascarada", () => {
    gerar([
      row({
        freelancer_cpf_casa: "11122233344",
        freelancer_cpf: "12345678909",
        repasse: pix("123******09", "CPF"),
      }),
    ]);

    expect(cpfCells()).toEqual(["111.222.333-44"]);
  });

  it("Pix de outro tipo mascarada: a coluna fica como com a chave desligada (sem CPF do Casa, \"—\")", () => {
    gerar([
      row({
        freelancer_cpf_casa: null,
        freelancer_cpf: "12345678909",
        repasse: pix("a***@exemplo.com", "EMAIL"),
      }),
    ]);

    expect(cpfCells()).toEqual(["—"]);
  });

  it("gêmeo com a chave desligada (Pix sem *): a coluna é a de hoje, mesmo com freelancer_cpf diferente", () => {
    gerar([
      // Hoje: sem CPF do Casa, o CPF sai da Pix do tipo CPF.
      row({
        freelancer_cpf_casa: null,
        freelancer_cpf: "12345678909",
        repasse: pix("98765432100", "CPF"),
      }),
      // Hoje: o CPF do Casa vem na frente.
      row({
        vacancy_id: "v2",
        candidacy_id: "c2",
        freelancer_name: "Bia",
        freelancer_cpf_casa: "11122233344",
        freelancer_cpf: "12345678909",
        repasse: pix("98765432100", "CPF"),
      }),
      // Hoje: Pix de outro tipo e sem CPF do Casa, "—" (o freelancer_cpf não entra).
      row({
        vacancy_id: "v3",
        candidacy_id: "c3",
        freelancer_name: "Cai",
        freelancer_cpf_casa: null,
        freelancer_cpf: "12345678909",
        repasse: pix("cai@exemplo.com", "EMAIL"),
      }),
    ]);

    expect(cpfCells()).toEqual(["987.654.321-00", "111.222.333-44", "—"]);
  });
});
