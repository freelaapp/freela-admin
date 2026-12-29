import { describe, expect, it } from "vitest";

import { announceArrived, announceMore, countedAtText, failureText, footerText, newRowsText, noMatchHint, noMatchTitle, type ListNoun } from "./server-list-texts";

const payments: ListNoun = { one: "pagamento", many: "pagamentos", gender: "m", the: "os pagamentos" };
const reviews: ListNoun = { one: "avaliação", many: "avaliações", gender: "f", the: "as avaliações" };
const base = { shown: 50, total: 1459, approx: false, hasMore: true, noun: payments };

describe("rodapé", () => {
  it("exato, com ponto de milhar", () => {
    expect(footerText(base)).toBe("Mostrando 50 de 1.459 pagamentos");
  });
  it("contado há pouco diz 'cerca de'", () => {
    expect(footerText({ ...base, total: 232394, approx: true })).toBe("Mostrando 50 de cerca de 232.394 pagamentos");
  });
  it("sem mais páginas usa o que está aberto, no masculino e no feminino", () => {
    expect(footerText({ ...base, shown: 37, hasMore: false })).toBe("Mostrando todos os 37 pagamentos");
    expect(footerText({ ...base, shown: 37, hasMore: false, noun: reviews })).toBe("Mostrando todas as 37 avaliações");
    expect(footerText({ ...base, shown: 1, hasMore: false })).toBe("Mostrando 1 pagamento");
  });
  it("nunca escreve 'de' um total menor ou igual ao que já está aberto", () => {
    expect(footerText({ ...base, shown: 100, total: 100 })).toBe("Mostrando 100 pagamentos");
    expect(footerText({ ...base, total: null })).toBe("Mostrando 50 pagamentos");
  });
});

describe("contado no banco", () => {
  const at = new Date("2026-12-29T17:32:10Z").getTime(); // 14h32 em Brasília
  it("hora exata quando o número é exato; intervalo de 5 min quando é guardado", () => {
    expect(countedAtText(at, false)).toBe("Contado no banco às 14h32, com os filtros da tela.");
    expect(countedAtText(at, true)).toBe("Contado no banco entre 14h27 e 14h32, com os filtros da tela.");
  });
});

describe("vazio por busca e erro", () => {
  it("concorda o gênero", () => {
    expect(noMatchTitle(payments, "com “bar” e Falhou")).toBe("Nenhum pagamento com “bar” e Falhou.");
    expect(noMatchTitle(reviews, "")).toBe("Nenhuma avaliação com esses filtros.");
  });
  it("dica conforme a busca", () => {
    expect(noMatchHint("letters", false)).toBe("Confira os acentos (“joao” não acha “João”) ou use menos letras.");
    expect(noMatchHint("digits", true)).toBe("O telefone é procurado pelo começo. Digite o DDD primeiro.");
    expect(noMatchHint(null, false)).toBe("Mude ou limpe os filtros.");
  });
  it("cada falha tem o seu texto", () => {
    expect(failureText("network", payments)).toBe("Não conseguimos carregar os pagamentos. Confira a conexão e toque em Tentar de novo.");
    expect(failureText("forbidden", payments)).toMatch(/^Seu acesso não inclui esta lista/);
    expect(failureText("missing", payments)).toBe("Esta lista ainda não está disponível neste ambiente.");
    expect(failureText("busy", payments)).toMatch(/^Muitas buscas em pouco tempo/);
    expect(failureText("invalid", payments)).toMatch(/^Não conseguimos usar esses filtros/);
  });
});

describe("linhas novas e anúncios", () => {
  const cases = { one: "caso novo", many: "casos novos" };
  it("'Pelo menos' só quando é diferença de totais", () => {
    expect(newRowsText(3, true, cases)).toBe("3 casos novos");
    expect(newRowsText(3, false, cases)).toBe("Pelo menos 3 casos novos");
    expect(newRowsText(1, false, cases)).toBe("Pelo menos 1 caso novo");
    expect(newRowsText(-2, false, cases)).toBe("A lista mudou");
    expect(newRowsText(0, false, cases)).toBeNull();
  });
  it("anúncios do leitor de tela", () => {
    expect(announceArrived(50, 1459, payments)).toBe("1.459 pagamentos. Mostrando 50.");
    expect(announceMore(50, 100, 1459)).toBe("Mais 50 linhas. Mostrando 100 de 1.459.");
  });
});
