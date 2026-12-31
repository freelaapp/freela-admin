import type { jsPDF } from "jspdf";
import { dateTimeBR } from "@/modules/admin/application/engagement-format";
import type { GeneralReport } from "@/modules/admin/application/general-reports";
import { PdfWriter } from "./engagement-pdf";

/** A fonte do PDF não escreve emoji nem alfabeto fora do latino: um só estraga a linha inteira. */
const printable = (text: string) =>
  text
    .replace(/[^\x20-\x7E -ÿ–—‘’“”•…€]/g, "")
    .replace(/ {2,}/g, " ")
    .trim();

/**
 * PDF dos relatórios gerais, escrito como texto. Antes a tela era fotografada com o html2canvas, que
 * não lê as cores `oklch` do tema (nenhum PDF saía) e não comporta uma lista de centenas de linhas.
 */
export function buildGeneralReportPdf(title: string, report: GeneralReport, generatedAt: Date): jsPDF {
  const w = new PdfWriter();
  w.header(title, `Gerado em ${dateTimeBR(generatedAt)}`);
  if (report.cards) {
    w.table(
      { title: report.heading, head: ["Indicador", "Valor"], rows: report.cards.map((c) => [c.label, c.value]) },
      [132, 50],
      [false, true],
    );
    for (const c of report.cards) if (c.note) w.paragraph(`${c.label} = ${c.note}`, 8);
  }
  if (report.table) {
    const { head, rows, widths, right } = report.table;
    w.table({ title: report.heading, head, rows: rows.map((r) => r.map(printable)) }, widths, right);
  }
  for (const note of report.notes ?? []) w.paragraph(printable(note), 8);
  w.footer("Freela Food Admin — Relatório gerado automaticamente");
  return w.doc;
}
