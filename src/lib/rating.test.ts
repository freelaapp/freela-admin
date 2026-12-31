import { readFileSync, readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { formatRating } from "./rating";

describe("número com vírgula nas telas", () => {
  it.each([
    [5, "5,0"],
    [4.6, "4,6"],
    [4.75, "4,8"],
  ])("%s vira %s", (value, text) => {
    expect(formatRating(value)).toBe(text);
  });

  it("nenhuma tela, planilha ou PDF escreve casa decimal com ponto", () => {
    const wrong = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
      // Vale trocar o ponto (replace) ou partir nele para pôr o separador de milhar (split).
      .filter((file) => /\.toFixed\([12]\)(?!\)*\s*\.(replace|split))/.test(readFileSync(`src/${file}`, "utf8")));
    expect(wrong).toEqual([]);
  });
});
