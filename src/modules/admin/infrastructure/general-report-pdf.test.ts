import { describe, expect, it } from "vitest";
import type { GeneralReport } from "@/modules/admin/application/general-reports";
import { buildGeneralReportPdf } from "./general-report-pdf";

const NOW = new Date("2026-12-16T18:00:00.000Z");
const report = (rows: string[][]): GeneralReport => ({
  heading: "Empresas",
  table: { head: ["Empresa", "Jobs"], rows, widths: [142, 40], right: [false, true] },
});

// jsPDF de verdade, sem mock: o defeito corrigido era o PDF nem chegar a ser gerado.
describe("PDF dos relatórios gerais", () => {
  it("gera o arquivo, em páginas, com todas as linhas como texto", () => {
    const rows = Array.from({ length: 700 }, (_, i) => [`Empresa ${i}`, String(i)]);
    const doc = buildGeneralReportPdf("Empresas que mais contratam", report(rows), NOW);
    const raw = doc.output();
    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(doc.getNumberOfPages()).toBeGreaterThan(15);
    expect(raw).toContain("(Empresa 0)");
    expect(raw).toContain("(Empresa 699)");
  });

  it("tira do nome o que a fonte do PDF não escreve (emoji), sem perder o resto", () => {
    const raw = buildGeneralReportPdf("Teste", report([["Zoe 🎉 Souza", "1"]]), NOW).output();
    expect(raw).toContain("(Zoe Souza)");
  });

  it("indicadores saem com o valor e com a conta", () => {
    const raw = buildGeneralReportPdf(
      "Cancelamentos",
      { heading: "Cancelamentos", cards: [{ label: "Taxa", value: "30.0%", note: "canceladas / total" }] },
      NOW,
    ).output();
    expect(raw).toContain("(30.0%)");
    expect(raw).toContain("(Taxa = canceladas / total)");
  });
});
