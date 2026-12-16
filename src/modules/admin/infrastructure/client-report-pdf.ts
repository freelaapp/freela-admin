/**
 * O html2canvas acha a linha de base de cada fonte com uma imagem de 1 px ao lado de um texto, na própria
 * página. O Tailwind põe toda imagem como `block`, a medida sai errada e o texto desce ~8 px no PDF.
 * Esta regra vale só para essa imagem de medição e só durante a geração.
 */
const BASELINE_FIX = 'body > div > img[width="1"][height="1"] { display: inline !important; }';

/**
 * Baixa a folha do relatório como PDF de UMA página A4. A folha já tem o tamanho e as cores do
 * documento; aqui ela só vira imagem (3×, nítida no papel) e entra na página inteira.
 */
export async function downloadClientReportPdf(sheet: HTMLElement, fileName: string): Promise<void> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  await document.fonts?.ready;
  const fix = document.createElement("style");
  fix.textContent = BASELINE_FIX;
  document.head.appendChild(fix);
  let canvas: HTMLCanvasElement;
  try {
    canvas = await html2canvas(sheet, {
      scale: 3,
      backgroundColor: "#ffffff",
      logging: false,
      // Só a folha interessa: pular o resto deixa a cópia da página leve.
      ignoreElements: (el) => el.tagName === "ASIDE" || el.tagName === "IFRAME",
      onclone: (doc, clone) => {
        // O tema usa cores `oklch`, que o html2canvas não lê; na cópia o fundo da página é branco puro.
        doc.documentElement.style.background = "#ffffff";
        doc.body.style.background = "#ffffff";
        // A prévia pode estar encolhida (celular): a cópia sai sempre no tamanho real.
        const scaler = clone.closest<HTMLElement>("[data-report-scaler]");
        if (scaler) scaler.style.transform = "none";
      },
    });
  } finally {
    fix.remove();
  }
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  pdf.setProperties({ title: fileName.replace(/\.pdf$/, "") });
  pdf.addImage(canvas, "PNG", 0, 0, 210, 297, undefined, "FAST");
  pdf.save(fileName);
}
