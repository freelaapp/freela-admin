import { describe, expect, it } from "vitest";

import { GROUP_LABELS, filtersFromParams } from "./cases-presentation";
import { REPLACED_SCREENS, replacedScreenOf } from "./replaced-screens";

describe("as cinco telas que viraram Casos", () => {
  it.each([
    ["/suspensoes", "Suspensões"],
    ["/ocorrencias", "Ocorrências"],
    ["/ocorrencias/abc", "Ocorrências"],
    ["/fila-do-suporte", "Fila do suporte"],
    ["/fila-do-suporte/solicitacoes", "Solicitações"],
    ["/fila-do-suporte/solicitacoes/abc", "Solicitações"],
    ["/contestacoes", "Contestações"],
  ])("%s é %s", (pathname, label) => {
    expect(replacedScreenOf(pathname)?.label).toBe(label);
  });

  it.each([
    "/",
    "/casos",
    "/casos/abc",
    "/dashboard",
    "/verificacao-servicos",
    "/financeiro",
    "/ocorrencias-antigas",
    "/fila-do-suporte-x",
  ])("%s não é uma delas", (pathname) => {
    expect(replacedScreenOf(pathname)).toBeNull();
  });

  it("cada link leva para o assunto que a faixa escreve", () => {
    expect(REPLACED_SCREENS).toHaveLength(5);
    for (const { href, subject } of REPLACED_SCREENS) {
      const url = new URL(href, "https://admin.exemplo");
      const { group } = filtersFromParams(url.searchParams);
      expect(url.pathname).toBe("/casos");
      expect(group && GROUP_LABELS[group]).toBe(subject);
    }
  });
});
