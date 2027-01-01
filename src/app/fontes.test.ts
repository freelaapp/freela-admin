import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");

/** Os arquivos que pedem fonte do Google ao `next/font`. */
function filesWithGoogleFonts(): { file: string; source: string }[] {
  return (readdirSync(SRC, { recursive: true }) as string[])
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => ({ file, source: readFileSync(join(SRC, file), "utf8") }))
    .filter(({ source }) => source.includes("next/font/google"));
}

/**
 * Com pesos fixos (`weight: ["700", "800"]`), o Google às vezes devolve o endereço da fonte sem a
 * extensão do arquivo (8 de 120 pedidos da Montserrat em 31/12/2026), e o `next build` para com
 * "Cannot read properties of null (reading '1')". A fonte variável não passou por isso em 120 pedidos.
 */
describe("fontes do Google", () => {
  it("são pedidas na versão variável, sem lista de pesos", () => {
    const files = filesWithGoogleFonts();
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter(({ source }) => /\bweight\s*:/.test(source)).map(({ file }) => file)).toEqual([]);
  });
});
