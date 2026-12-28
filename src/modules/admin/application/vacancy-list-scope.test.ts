import { describe, expect, it } from "vitest";

import { escopoDaLista, janelaDoEscopo, textoDoRecorte } from "./vacancy-list-scope";

// 28/12/2026 às 23h30 em Brasília (já é dia 29 em UTC): a janela é pelo dia de Brasília.
const AGORA = new Date("2026-12-29T02:30:00.000Z");
const base = { modoPainel: false, dia: "", busca: "", dias: 30 as number | null };
const pedido = (over: Partial<typeof base>) => janelaDoEscopo(escopoDaLista({ ...base, ...over }, AGORA), AGORA);

describe("Vagas Empresa: o que cada modo pede à API", () => {
  it("painel: de 8 dias atrás em diante, mais o serviço ainda em andamento", () => {
    // 7 dias depois do FIM do turno (a regra do quadro), e o turno pode acabar no dia seguinte.
    expect(pedido({ modoPainel: true })).toEqual({ from: "2026-12-20", pending: "in_progress" });
  });

  it("o painel não muda com a busca e o período deixados na tabela", () => {
    expect(escopoDaLista({ ...base, modoPainel: true, busca: "cantina", dias: 90 })).toEqual(
      escopoDaLista({ ...base, modoPainel: true }),
    );
  });

  it("tabela: últimos 30 dias, tudo o que vem e as antigas sem desfecho", () => {
    expect(pedido({})).toEqual({ from: "2026-11-28", pending: "all" });
    expect(pedido({ dias: 90 })).toEqual({ from: "2026-09-29", pending: "all" });
  });

  it("todo o histórico: sem data", () => {
    expect(pedido({ dias: null })).toEqual({});
  });

  it("dia escolhido: só ele, no painel e na tabela", () => {
    const dia = { from: "2026-10-05", to: "2026-10-05", pending: "none" };
    expect(pedido({ dia: "2026-10-05" })).toEqual(dia);
    expect(pedido({ modoPainel: true, dia: "2026-10-05" })).toEqual(dia);
  });

  it("no painel, dia de 8 dias atrás em diante já está na lista dele: o pedido é o mesmo", () => {
    const painel = { from: "2026-12-20", pending: "in_progress" };
    expect(pedido({ modoPainel: true, dia: "2026-12-20" })).toEqual(painel);
    expect(pedido({ modoPainel: true, dia: "2027-01-10" })).toEqual(painel);
    expect(pedido({ modoPainel: true, dia: "2026-12-19" })).toMatchObject({ from: "2026-12-19", to: "2026-12-19" });
    // A tabela não tem garantia de ter a lista do painel: pede o dia.
    expect(pedido({ dia: "2026-12-28" })).toMatchObject({ from: "2026-12-28", to: "2026-12-28" });
  });

  it("ano ainda sendo digitado no campo de data não vira pedido", () => {
    expect(pedido({ dia: "0202-10-05" })).toEqual({ from: "2026-11-28", pending: "all" });
    expect(pedido({ dia: "12026-10-05" })).toEqual({ from: "2026-11-28", pending: "all" });
  });

  it("busca: em todo o histórico; com dia escolhido, dentro dele", () => {
    expect(pedido({ busca: "cantina" })).toEqual({ q: "cantina" });
    expect(pedido({ busca: "cantina", dia: "2026-10-05" })).toEqual({
      from: "2026-10-05",
      to: "2026-10-05",
      pending: "none",
      q: "cantina",
    });
  });

  it("com menos de 3 letras ainda não busca", () => {
    expect(pedido({ busca: "c" })).toEqual({ from: "2026-11-28", pending: "all" });
    expect(pedido({ busca: "co " })).toEqual({ from: "2026-11-28", pending: "all" });
    expect(pedido({ busca: "coc" })).toEqual({ q: "coc" });
  });
});

describe("textoDoRecorte: a tela diz o que está mostrando", () => {
  const texto = (over: Partial<typeof base>, n: number, fora: number) =>
    textoDoRecorte(escopoDaLista({ ...base, ...over }), n, fora, AGORA);

  it("período com vagas de fora: diz desde quando e quantas faltam", () => {
    expect(texto({}, 812, 973)).toBe(
      "812 vagas: serviço de 28/11/2026 em diante e as mais antigas ainda sem desfecho. Outras 973 mais antigas estão fora deste período.",
    );
  });

  it("sem nada de fora, diz que é tudo", () => {
    expect(texto({ dias: null }, 1785, 0)).toBe("Todas as 1785 vagas do histórico.");
    // API antiga: ignora o recorte e manda tudo.
    expect(texto({}, 1785, 0)).toBe("Todas as 1785 vagas do histórico.");
  });

  it("busca: em todo o histórico, ou no dia com aviso do que ficou de fora", () => {
    expect(texto({ busca: "cantina" }, 1, 0)).toBe('1 vaga com "cantina" em todo o histórico.');
    expect(texto({ busca: "cantina", dia: "2026-10-05" }, 0, 4)).toBe(
      '0 vagas com "cantina" em 05/10/2026. Outras 4 em outros dias.',
    );
  });

  it("busca sem resultado: lembra que a busca diferencia acento", () => {
    expect(texto({ busca: "cafe" }, 0, 0)).toBe(
      '0 vagas com "cafe" em todo o histórico. Confira os acentos: "cafe" não acha "café".',
    );
    expect(texto({ busca: "cafe", dia: "2026-10-05" }, 0, 0)).toBe(
      '0 vagas com "cafe" em 05/10/2026. Confira os acentos: "cafe" não acha "café".',
    );
  });

  it("dia escolhido sem busca: a barra do dia já diz", () => {
    expect(texto({ dia: "2026-10-05" }, 3, 900)).toBeNull();
  });
});
