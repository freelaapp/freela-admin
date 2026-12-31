import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** Marca Freela Food no Admin (contrato 06, §5.3, MD01). Lê os arquivos como texto. */
const ler = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const css = ler("src/app/globals.css");

const cor = (nome: string) => new RegExp(`--color-${nome}:\\s*(#[0-9a-f]{6});`).exec(css)?.[1];

/** Contraste da WCAG entre duas cores em hexadecimal. */
function contraste(a: string, b: string): number {
  const luz = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [alto, baixo] = [luz(a), luz(b)].sort((x, y) => y - x);
  return (alto + 0.05) / (baixo + 0.05);
}

describe("cores da marca", () => {
  it.each([
    ["primary", "#eaaa26"],
    ["primary-dark", "#d79c23"],
    ["primary-darker", "#8a5f00"],
    ["primary-foreground", "#111111"],
    ["sidebar-primary", "#eaaa26"],
    ["sidebar-primary-foreground", "#111111"],
    ["ring", "#111111"],
  ])("--color-%s é %s", (nome, valor) => {
    expect(cor(nome)).toBe(valor);
  });

  it("letra preta na mostarda passa; branca não; o marrom serve de letra no claro", () => {
    expect(contraste("#111111", "#eaaa26")).toBeGreaterThanOrEqual(4.5);
    expect(contraste("#111111", "#d79c23")).toBeGreaterThanOrEqual(4.5);
    expect(contraste("#ffffff", "#eaaa26")).toBeLessThan(4.5);
    expect(contraste("#8a5f00", "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it("a letra é Inter, presa no <html>", () => {
    const layout = ler("src/app/layout.tsx");
    expect(layout).toMatch(/Inter\(\{[^}]*variable: "--font-inter"/s);
    expect(layout).toMatch(/<html lang="pt-BR" className=\{inter\.variable\}>/);
    expect(layout).not.toMatch(/Geist|Poppins/);
    expect(css).toMatch(/--font-sans: var\(--font-inter\)/);
    expect(css).toMatch(/--font-display: var\(--font-inter\)/);
    expect(layout).toContain('title: "Freela Food Admin"');
  });
});

describe("peças: letra preta na mostarda", () => {
  const botao = ler("src/components/ui/button.tsx");
  const selo = ler("src/components/ui/badge.tsx");
  const chave = ler("src/components/ui/switch.tsx");

  it("botão principal, link e foco", () => {
    expect(botao).toContain('default: "bg-primary text-primary-foreground hover:bg-primary-dark"');
    expect(botao).toContain('link: "text-primary-darker underline-offset-4 hover:underline"');
    expect(botao).toContain("focus-visible:ring-ring");
  });

  it("selo principal e de aviso", () => {
    expect(selo).toContain("border-transparent bg-primary text-primary-foreground hover:bg-primary-dark");
    expect(selo).toContain("border-transparent bg-amber-500 text-[#111111] hover:bg-amber-600");
    expect(selo).toContain("focus:ring-ring");
  });

  it("chave ligada com bolinha preta, desligada com bolinha branca", () => {
    expect(chave).toContain('checked ? "bg-primary" : "bg-[#e5e5e5]"');
    expect(chave).toContain('checked ? "translate-x-[18px] bg-primary-foreground" : "translate-x-0.5 bg-white"');
    expect(chave).toContain("focus:ring-ring");
  });

  it("nenhuma das três peças digita a mostarda antiga", () => {
    for (const fonte of [botao, selo, chave]) expect(fonte).not.toMatch(/#eca826|#d4951e/i);
  });
});

describe("regra de transição, para as telas que ainda digitam a cor", () => {
  const regra = css.slice(css.indexOf("/* Marca:"));
  const FUNDOS = ":is(.bg-\\[\\#eca826\\], .bg-primary, .bg-amber-500, .bg-amber-600)";

  it("letra e ícone brancos sobre mostarda ou âmbar ficam pretos", () => {
    expect(regra).toContain(`${FUNDOS}.text-white,\n${FUNDOS} > svg.text-white { color: #111111; }`);
  });

  it("mostarda como letra vira marrom, menos o ícone", () => {
    expect(regra).toContain(":is(.text-\\[\\#eca826\\], .text-primary):not(svg) { color: #8a5f00; }");
  });

  it("dentro do preto, o foco e a letra continuam mostarda", () => {
    expect(regra).toContain(".bg-\\[\\#1d1d1b\\] * { --color-ring: #eaaa26; }");
    expect(regra).toContain(".bg-\\[\\#1d1d1b\\] :is(.text-\\[\\#eca826\\], .text-primary) { color: #eaaa26; }");
  });

  it("fica fora de camada, no fim do arquivo", () => {
    expect(css.indexOf("/* Marca:")).toBeGreaterThan(css.lastIndexOf("@layer"));
    expect(regra).not.toContain("@layer");
  });
});

describe("relatório do cliente e PDFs", () => {
  const folha = ler("src/app/(auth)/relatorios/cliente/_components/client-report-sheet.tsx");
  const estilo = ler("src/app/(auth)/relatorios/cliente/_components/client-report-sheet.module.css");
  const pdfs = ["contractor-report-pdf", "engagement-pdf"].map((n) => ler(`src/modules/admin/infrastructure/${n}.ts`));

  it("logo novo, 79×40, com o nome falado", () => {
    expect(folha).toContain('alt="Freela Food" width={79} height={40}');
    expect(estilo).toContain("width: 79px;");
  });

  it("a folha usa a mostarda e o preto do guia, em hexadecimal", () => {
    expect(estilo).not.toMatch(/#eca826|#1d1d1b/i);
    expect(estilo).toContain("#eaaa26");
    expect(estilo).toContain("#111111");
  });

  it("os PDFs pintam o fundo com a mostarda nova", () => {
    for (const fonte of pdfs) {
      expect(fonte).not.toContain("238, 168, 38");
      expect(fonte).toContain("234, 170, 38");
    }
    expect(pdfs[0]).toContain("setTextColor(138, 95, 0)");
    expect(pdfs[0]).not.toContain("196, 123, 14");
  });
});

describe("na tela é empresa, não contratante", () => {
  const pdf = ler("src/modules/admin/infrastructure/contractor-report-pdf.ts");

  it("PDF de contratados: nota, rodapé da página e nome do arquivo", () => {
    expect(pdf).toContain("Valor pago = pago pela empresa");
    expect(pdf).toContain("doc.text(`Freela Food · ${contractor.companyName");
    expect(pdf).toContain('contractor.companyName || "empresa"');
    expect(pdf).not.toMatch(/pelo contratante,|"contratante"/);
  });

  it("nenhuma tela escreve o nome antigo", () => {
    // Sem comentário. Só a palavra solta: `contratanteTelefone`, `r.contratantes` e
    // `"CONTRATANTE"` são nomes de código e ficam. "Contratantes — Casa" está escondido.
    const antigo = /(^|[\s>("'`])([Cc]ontratantes?|CONTRATANTES)(?=$|[\s.,;!?()<…"'`{])/;
    const sobras: string[] = [];
    for (const caminho of readdirSync(resolve(process.cwd(), "src"), { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/.test(caminho) || /\.test\.|__tests__|_tests|contratantes-casa/.test(caminho)) continue;
      const linhas = ler(`src/${caminho}`)
        .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ""))
        .split("\n");
      linhas.forEach((linha, i) => {
        const semComentario = linha.replace(/(^|\s)\/\/.*$/, "").replace('"Contratantes — Casa"', "");
        if (antigo.test(semComentario)) sobras.push(`${caminho}:${i + 1}: ${linha.trim()}`);
      });
    }
    expect(sobras).toEqual([]);
  });

  it("entrada do consultor", () => {
    expect(ler("src/app/(consultant)/consultor/login/page.tsx")).toContain("Entre para cadastrar freelancers e empresas");
  });
});
