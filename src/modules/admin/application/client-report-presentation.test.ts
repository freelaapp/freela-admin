import { describe, expect, it } from "vitest";

import { REPORT_FIXTURE } from "./client-report.fixture";
import {
  changeLine,
  changeValue,
  explainReport,
  missingFilter,
  notCompletedText,
  periodText,
  ratingCountText,
  reportFileName,
  reportMoney,
  searchClients,
  shorten,
} from "./client-report-presentation";

describe("formatos do relatório do cliente", () => {
  it("dinheiro com ponto de milhar e datas em dd/mm/aaaa", () => {
    expect(reportMoney(468000)).toBe("R$ 4.680,00");
    expect(reportMoney(124680005)).toBe("R$ 1.246.800,05");
    expect(reportMoney(0)).toBe("R$ 0,00");
    expect(periodText("2026-12-01", "2026-12-15")).toBe("01/12/2026 a 15/12/2026");
    expect(periodText("2026-12-15", "2026-12-15")).toBe("15/12/2026");
  });

  it("variação: porcentagem, reais, quantidade e pontos, com o sinal", () => {
    expect(changeLine({ kind: "PERCENT", value: 12 })).toBe("+12% sobre o período anterior");
    expect(changeLine({ kind: "PERCENT", value: -12 })).toBe("-12% sobre o período anterior");
    expect(changeLine({ kind: "COUNT", value: 5 })).toBe("+5 sobre o período anterior");
    expect(changeLine({ kind: "MONEY", value: 13000 })).toBe("+R$ 130,00 sobre o anterior");
    expect(changeLine({ kind: "COUNT", value: 0 })).toBe("Igual ao período anterior");
    expect(changeLine({ kind: "NONE" })).toBe("Sem base de comparação");
    expect(changeValue({ kind: "POINTS", value: -3.5 })).toBe("-3,5 pontos");
    expect(changeValue({ kind: "POINTS", value: 1 })).toBe("+1 ponto");
    expect(changeValue({ kind: "NONE" })).toBeNull();
  });

  it("faixa das não concluídas: uma, duas ou mais partes; some quando é zero", () => {
    const parts = [
      { key: "A", count: 1, text: "1 falta de freelancer" },
      { key: "B", count: 2, text: "2 vagas sem freelancer" },
      { key: "C", count: 1, text: "1 cancelada pelo suporte" },
    ];
    expect(notCompletedText({ notCompleted: { count: 1, parts: parts.slice(0, 1) } })).toEqual({
      title: "1 vaga não concluída:",
      detail: "1 falta de freelancer.",
    });
    expect(notCompletedText({ notCompleted: { count: 4, parts } })?.detail).toBe(
      "1 falta de freelancer, 2 vagas sem freelancer e 1 cancelada pelo suporte.",
    );
    expect(notCompletedText({ notCompleted: { count: 0, parts: [] } })).toBeNull();
  });

  it("nome do arquivo sem acento e sem caractere especial", () => {
    expect(reportFileName("Padaria & Café do João (Centro)", "2026-12-01", "2026-12-15")).toBe(
      "Relatorio-Padaria-Cafe-do-Joao-Centro-2026-12-01-a-2026-12-15.pdf",
    );
    expect(reportFileName("***", "2026-12-01", "2026-12-15")).toBe(
      "Relatorio-Cliente-2026-12-01-a-2026-12-15.pdf",
    );
  });

  it("texto longo é cortado com reticências e o curto fica igual", () => {
    expect(shorten("Ana  Souza", 20)).toBe("Ana Souza");
    expect(shorten("Maria Aparecida dos Santos", 12)).toBe("Maria Apare…");
  });

  it("avaliações no singular, no plural e sem nenhuma", () => {
    expect(ratingCountText(1)).toBe("de 5,0 · 1 avaliação");
    expect(ratingCountText(18)).toBe("de 5,0 · 18 avaliações");
    expect(ratingCountText(0)).toBe("sem avaliações no período");
  });

  it("o que falta para gerar", () => {
    const ok = { clientId: "c1", period: "this_month" as const, from: "", to: "" };
    expect(missingFilter(ok)).toBeNull();
    expect(missingFilter({ ...ok, clientId: null })).toBe("Escolha um cliente.");
    expect(missingFilter({ ...ok, period: "custom" })).toBe("Preencha a data inicial e a final.");
    expect(missingFilter({ ...ok, period: "custom", from: "2026-12-10", to: "2026-12-01" })).toContain(
      "A data final",
    );
  });

  it("ver a conta: cada número com a conta feita e a fonte", () => {
    const items = explainReport(REPORT_FIXTURE);
    const how = (title: string) => items.find((i) => i.title === title)?.how ?? "";
    expect(how("Vagas abertas")).toContain("36 concluídas + 6 não concluídas = 42");
    expect(how("Eficiência")).toContain("36 ÷ 42 × 100 = 85,7%");
    expect(how("Ticket médio")).toContain("R$ 4.680,00 ÷ 36 = R$ 130,00");
    expect(how("Faltas")).toContain("Mais 1 falta foi coberta por outro freelancer");
    expect(items.every((i) => i.what && i.how && i.source)).toBe(true);
    const old = explainReport({ ...REPORT_FIXTURE, estimatedCount: 2 });
    expect(old.find((i) => i.title === "Faturamento")?.how).toContain("2 vagas antigas não têm");
  });
});

describe("busca de cliente", () => {
  const base = REPORT_FIXTURE.client;
  const clients = [
    { ...base, id: "a", name: "Padaria do João", city: "Campinas", uf: "SP" },
    { ...base, id: "p", name: "Rede Gigante", city: "Santos", uf: "SP", planName: "Premium", eligible: false },
    { ...base, id: "b", name: "Grill Norte", city: "Recife", uf: "PE", otherNames: ["Norte Alimentos Ltda", "Maria Souza"], document: "12345678000190" },
    { ...base, id: "c", name: "Bistrô Azul", city: "Santos", uf: "SP" },
  ];
  const ids = (text: string) => searchClients(clients, text).map((m) => m.client.id);

  it("sem texto: todos, com quem pode ser escolhido antes", () => {
    expect(ids("")).toEqual(["a", "b", "c", "p"]);
  });

  it("acha pela razão social ou pelo responsável, sem acento, e diz o que casou", () => {
    const m = searchClients(clients, "alimentos");
    expect(m.map((x) => [x.client.id, x.also])).toEqual([["b", "Norte Alimentos Ltda"]]);
    expect(searchClients(clients, "souza")[0].also).toBe("Maria Souza");
    expect(ids("joao")).toEqual(["a"]);
    expect(searchClients(clients, "joao")[0].also).toBeNull();
  });

  it("cada palavra casa em qualquer campo, fora de ordem", () => {
    expect(ids("recife alimentos")).toEqual(["b"]);
    expect(ids("sp santos")).toEqual(["c", "p"]);
    expect(ids("santos alimentos")).toEqual([]);
  });

  it("CNPJ com ou sem pontuação, inteiro ou em parte", () => {
    for (const t of ["12345678000190", "12.345.678/0001-90", "12345678", "0001-90"]) expect(ids(t)).toEqual(["b"]);
    expect(searchClients(clients, "12.345.678/0001-90")[0].also).toBe("CNPJ 12.345.678/0001-90");
    expect(ids("99.999")).toEqual([]);
  });

  it("API antiga (sem os campos novos): busca só pelo nome e pela cidade, como antes", () => {
    const old = [{ ...base, id: "o", name: "Padaria", city: "Santos", uf: "SP" }];
    expect(searchClients(old, "padaria santos").map((m) => m.client.id)).toEqual(["o"]);
    expect(searchClients(old, "123")).toEqual([]);
  });

  it("não deixa a palavra casar atravessando dois campos", () => {
    expect(ids("riso")).toEqual([]); // "...Azul | Santos"; "Gigante | Santos"
    expect(ids("sp sa")).toEqual(["c", "p"]);
  });
});
