import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";

import {
  CASE_TOPICS,
  DEFAULT_CASE_FILTERS,
  activeFilterCount,
  bandGroups,
  belongsToList,
  caseProblemOf,
  caseRefetchMs,
  idFromSearch,
  momentLabel,
  ownerSince,
  stageModeOf,
  countsSummary,
  dayLabel,
  filtersFromParams,
  filtersToQuery,
  hourLabel,
  isCasesUnavailable,
  topicsOf,
  whoLabel,
  withFilters,
} from "./cases-presentation";
import { caseChoice, caseCounts, caseDetail, caseItem, caseSignal, caseStage } from "./cases.test-fixtures";

const httpError = (status: number, code?: string) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message: "x" } } : {},
  });

describe("filtros e endereço", () => {
  const read = (query: string) => filtersFromParams(new URLSearchParams(query));

  it("sem nada no endereço é o padrão, e o padrão não escreve nada", () => {
    expect(read("")).toEqual(DEFAULT_CASE_FILTERS);
    expect(filtersToQuery(DEFAULT_CASE_FILTERS)).toBe("");
  });

  it("lê e devolve todos os filtros", () => {
    const query =
      "situacao=resolvidos&assunto=sem-gente&dono=eu&por=sistema&empresa=emp-1&cidade=S%C3%A3o+Paulo&de=2026-12-01&ate=2026-12-29";
    const filters = read(query);
    expect(filters).toEqual({
      tab: "CLOSED",
      group: "STAFFING",
      topic: null,
      owner: "me",
      legacy: false,
      closedBy: "SYSTEM",
      companyUserId: "emp-1",
      cityId: "São Paulo",
      from: "2026-12-01",
      to: "2026-12-29",
    });
    expect(read(filtersToQuery(filters))).toEqual(filters);
  });

  it("valor estranho é ignorado", () => {
    expect(
      read("situacao=x&assunto=y&dono=z&antigos=sim&por=eu&empresa=a%20b&de=ontem&ate=2026-13-40"),
    ).toEqual(DEFAULT_CASE_FILTERS);
  });

  it("'resolvido por' só vale em Resolvidos", () => {
    expect(read("por=sistema").closedBy).toBeNull();
    const closed = withFilters(DEFAULT_CASE_FILTERS, { tab: "CLOSED", closedBy: "ADMIN" });
    expect(withFilters(closed, { tab: "WAITING" }).closedBy).toBeNull();
  });

  it.each([
    ["presenca", "faltou", "PRESENCE", "ATTENDANCE", "Faltou ou não?"],
    ["presenca", "reclamacao", "PRESENCE", "COMPANY_COMPLAINT", "A empresa reclamou"],
    ["presenca", "sem-fechar", "PRESENCE", "OLD_SERVICE", "Serviço sem fechar"],
    ["punicao", "discorda", "PENALTY", "DISAGREES", "O freelancer discorda"],
    ["punicao", "falta", "PENALTY", "FAULT", "O que fazer com a falta?"],
    ["punicao", "conversa", "PENALTY", "TALK", "Suspenso, falta conversar"],
    ["dinheiro", "saque", "MONEY", "WITHDRAWAL", "Saque com falha"],
    ["dinheiro", "nota", "MONEY", "NOTE", "Nota recusada"],
    ["dinheiro", "devolucao", "MONEY", "REFUND", "Devolução parada"],
  ] as const)("a pergunta vai e volta no endereço: %s, %s", (subject, slug, group, topic, label) => {
    const query = `?assunto=${subject}&pergunta=${slug}`;
    const filters = read(query);
    expect(filters).toEqual({ ...DEFAULT_CASE_FILTERS, group, topic });
    expect(filtersToQuery(filters)).toBe(query);
    expect(CASE_TOPICS[topic].label).toBe(label);
    expect(topicsOf(group)).toContain(topic);
  });

  it("as perguntas saem na ordem da tela, e dois assuntos não têm nenhuma", () => {
    expect(topicsOf("PRESENCE")).toEqual(["ATTENDANCE", "COMPANY_COMPLAINT", "OLD_SERVICE"]);
    expect(topicsOf("PENALTY")).toEqual(["DISAGREES", "FAULT", "TALK"]);
    expect(topicsOf("MONEY")).toEqual(["WITHDRAWAL", "NOTE", "REFUND"]);
    expect(topicsOf("STAFFING")).toEqual([]);
    expect(topicsOf("CONVERSATION")).toEqual([]);
    expect(topicsOf(null)).toEqual([]);
  });

  it("pergunta estranha, sem assunto ou de outro assunto é ignorada", () => {
    const penalty = { ...DEFAULT_CASE_FILTERS, group: "PENALTY" };
    expect(read("assunto=punicao&pergunta=x")).toEqual(penalty);
    expect(read("assunto=punicao&pergunta=saque")).toEqual(penalty);
    expect(read("pergunta=discorda")).toEqual(DEFAULT_CASE_FILTERS);
    expect(read("assunto=y&pergunta=discorda")).toEqual(DEFAULT_CASE_FILTERS);
  });

  it("trocar o assunto limpa a pergunta; os outros filtros não mexem nela", () => {
    const open = read("assunto=punicao&pergunta=discorda");
    expect(withFilters(open, { group: "MONEY" })).toMatchObject({ group: "MONEY", topic: null });
    expect(withFilters(open, { group: null }).topic).toBeNull();
    expect(withFilters(open, { tab: "WAITING", owner: "me" }).topic).toBe("DISAGREES");
    expect(withFilters(open, { topic: "TALK" }).topic).toBe("TALK");
    expect(withFilters(open, { group: "MONEY", topic: "NOTE" }).topic).toBe("NOTE");
    // O botão do assunto mostra o número do assunto inteiro: tocar nele de novo abre tudo.
    expect(withFilters(open, { group: "PENALTY" })).toMatchObject({ group: "PENALTY", topic: null });
  });

  it("conta os filtros ligados (a situação e os antigos não são filtro)", () => {
    expect(activeFilterCount(read("situacao=esperando&antigos=1"), "")).toBe(0);
    expect(activeFilterCount(read("assunto=presenca&dono=ninguem"), "ana")).toBe(3);
    // A pergunta é parte do assunto: não conta de novo.
    expect(activeFilterCount(read("assunto=presenca&pergunta=faltou"), "")).toBe(1);
  });
});

describe("números e textos", () => {
  it("o resumo só diz o que é maior que zero", () => {
    expect(countsSummary(caseCounts({ now: 1, overdue: 3, closedTodayBySystem: 4 }))).toEqual({
      urgent: ["1 é para agora", "3 passaram do prazo"],
      system: "O sistema resolveu 4 hoje",
    });
    expect(countsSummary(caseCounts({ now: 2, overdue: 1, closedTodayBySystem: null }))).toEqual({
      urgent: ["2 são para agora", "1 passou do prazo"],
      system: null,
    });
    expect(countsSummary(caseCounts({ now: 0, overdue: 0, closedTodayBySystem: 0 }))).toEqual({
      urgent: [],
      system: null,
    });
  });

  it("quem é, na conversa: de que lado escreve, a empresa e o nome de quem escreveu", () => {
    const request = { subject: "x", from: "COMPANY" as const, name: "Rita" };
    const talk = { stage: "CONVERSATION" as const, person: null };
    expect(whoLabel(caseItem({ ...talk, request }))).toBe("Empresa · Bar Exemplo · Rita");
    // A conta da empresa costuma ter o nome dela: uma vez basta.
    expect(whoLabel(caseItem({ ...talk, request: { ...request, name: "Bar Exemplo" } }))).toBe(
      "Empresa · Bar Exemplo",
    );
    expect(
      whoLabel(caseItem({ ...talk, company: null, request: { ...request, from: "PROVIDER" } })),
    ).toBe("Freelancer · Rita");
  });

  it("hora e dia são os de Brasília", () => {
    expect(hourLabel("2026-12-29T17:05:00.000Z")).toBe("14h05");
    expect(dayLabel("2026-12-28T02:00:00.000Z")).toBe("27/12");
  });

  it("faixa nova só quando band muda, na ordem recebida", () => {
    const items = [
      caseItem({ id: "a", band: "NOW" }),
      caseItem({ id: "b", band: "NOW" }),
      caseItem({ id: "c", band: "LATER" }),
      caseItem({ id: "d", band: "NOW" }),
    ];
    expect(bandGroups(items).map((g) => [g.band, g.items.map((i) => i.id)])).toEqual([
      ["NOW", ["a", "b"]],
      ["LATER", ["c"]],
      ["NOW", ["d"]],
    ]);
  });
});

describe("Central desligada", () => {
  it("404 sem ser caso não encontrado", () => {
    expect(isCasesUnavailable(httpError(404, "FEATURE_DISABLED"))).toBe(true);
    expect(isCasesUnavailable(httpError(404))).toBe(true);
    expect(isCasesUnavailable(httpError(404, "CASE_NOT_FOUND"))).toBe(false);
    expect(isCasesUnavailable(httpError(500))).toBe(false);
    expect(isCasesUnavailable(new Error("rede"))).toBe(false);
    expect(isCasesUnavailable(null)).toBe(false);
  });
});

describe("o que a etapa mostra (stageModeOf)", () => {
  const on = caseChoice({ choice: "ATTENDED" });
  const off = caseChoice({ choice: "NO_SHOW", enabled: false });
  it.each([
    ["done", caseStage({ state: "DONE", canDecide: false })],
    ["forbidden", caseStage({ canDecide: false, choices: [on] })],
    ["nothing", caseStage({ signals: [caseSignal({ state: "CLOSED" })] })],
    ["today", caseStage()],
    ["locked", caseStage({ choices: [off] })],
    ["decide", caseStage({ choices: [off, on] })],
  ])("%s", (mode, stage) => {
    expect(stageModeOf(stage)).toBe(mode);
  });

  it("falta de gente com o sistema cuidando não mostra formulário, mesmo com as respostas", () => {
    const solved = caseChoice({ choice: "STAFFING_SOLVED" });
    const watching = caseStage({ stage: "STAFFING", state: "WATCHING", choices: [solved] });
    expect(stageModeOf(watching)).toBe("today");
    expect(stageModeOf({ ...watching, state: "OPEN" })).toBe("decide");
    // A regra é só da falta de gente.
    expect(stageModeOf(caseStage({ state: "WATCHING", choices: [on] }))).toBe("decide");
  });

  it("Reabrir e Desfazer têm lugar próprio e não contam", () => {
    const choices = [
      caseChoice({ choice: "REOPEN" }),
      caseChoice({ choice: "UNDO_PENALTY" }),
    ];
    expect(stageModeOf(caseStage({ choices }))).toBe("today");
    expect(stageModeOf(caseStage({ choices: [...choices, off] }))).toBe("locked");
  });
});

describe("erros pelo código (caseProblemOf)", () => {
  const failed = (status: number, code?: string, message = "Mensagem da API.") =>
    new AxiosError("x", "ERR", undefined, undefined, {
      status,
      statusText: "",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: code ? { error: { code, message, ownerName: "Fulana" } } : {},
    });
  const kept = " O que você escreveu continua aqui.";

  it("sem internet, nada foi enviado", () => {
    expect(caseProblemOf(null, false)).toMatchObject({
      text: "Você está sem internet. Nada foi enviado. O que você escreveu continua aqui.",
      actions: ["retry"],
      unknown: false,
    });
  });

  it("sem resposta ou 5xx numa gravação: não se sabe, e nunca diz que nada mudou", () => {
    for (const err of [new AxiosError("caiu"), failed(502)]) {
      const problem = caseProblemOf(err, true);
      expect(problem).toMatchObject({
        text: "Não tivemos resposta. Confira no histórico se ficou registrado antes de tentar de novo.",
        actions: ["reload"],
        unknown: true,
      });
      expect(problem.text).not.toMatch(/nada mudou/i);
    }
  });

  it("sem resposta ao decidir repete com o mesmo código", () => {
    expect(caseProblemOf(failed(500), true, "decision")).toMatchObject({
      text: expect.stringContaining("A decisão pode ter valido ou não."),
      actions: ["retry"],
      decisionId: "keep",
      unknown: true,
    });
  });

  it.each([
    [404, "CASE_NOT_FOUND", "Não achamos este caso. Volte para a lista.", ["list"], "keep"],
    [403, "CASE_STAGE_FORBIDDEN", "Mensagem da API.", [], "keep"],
    [409, "CASE_CHANGED", "Mensagem da API." + kept, ["reload"], "keep"],
    [409, "CASE_STAGE_DECIDED", "Mensagem da API.", ["reload", "next"], "keep"],
    [
      409,
      "CASE_DECISION_IN_PROGRESS",
      "Uma decisão deste caso está sendo aplicada agora. Esta tela se atualiza sozinha.",
      [],
      "keep",
    ],
    [409, "CASE_ALREADY_ASSUMED", "Mensagem da API.", [], "keep"],
    [409, "CASE_CHOICE_BLOCKED", "Mensagem da API." + kept, ["reload"], "keep"],
    [409, "CASE_AMOUNT_CHANGED", "Mensagem da API." + kept, ["reload"], "keep"],
    [409, "CASE_OWNER_REFUSED", "Mensagem da API." + kept, ["reload"], "new"],
    [422, "CASE_NOTE_REQUIRED", "Mensagem da API.", [], "keep"],
    [
      400,
      "OUTRA",
      "Não deu para registrar. Atualize o caso e tente de novo. O que você escreveu continua aqui.",
      ["reload"],
      "keep",
    ],
  ])("%i %s", (status, code, text, actions, decisionId) => {
    expect(caseProblemOf(failed(status, code), true)).toMatchObject({
      code,
      text,
      actions,
      decisionId,
      unknown: false,
    });
  });

  it("diz o campo que faltou e o nome de quem está com o caso", () => {
    expect(caseProblemOf(failed(422, "CASE_NOTE_REQUIRED"), true).field).toBe("note");
    expect(caseProblemOf(failed(409, "CASE_ALREADY_ASSUMED"), true).ownerName).toBe("Fulana");
  });
});

describe("caso aberto: contas", () => {
  const now = new Date("2026-12-29T17:05:00.000Z");

  it("hora do histórico em Brasília: hoje, ontem e antes", () => {
    expect(momentLabel("2026-12-29T17:05:00.000Z", now)).toBe("14h05");
    expect(momentLabel("2026-12-29T01:00:00.000Z", now)).toBe("ontem, 22h00");
    expect(momentLabel("2026-12-26T17:05:00.000Z", now)).toBe("26/12, 14h05");
  });

  it("desde quando: a última vez que aquela pessoa pegou", () => {
    const item = (at: string, who: string, text: string) => ({
      id: at,
      at,
      who,
      text,
      note: null,
      noteErased: false,
      origin: "CASE" as const,
    });
    const timeline = [
      item("2026-12-29T15:00:00.000Z", "Ana", "anotou"),
      item("2026-12-29T14:00:00.000Z", "Ana", "pegou o caso de Bia"),
      item("2026-12-28T10:00:00.000Z", "Ana", "pegou o caso"),
    ];
    expect(ownerSince(timeline, "Ana")).toBe("2026-12-29T14:00:00.000Z");
    expect(ownerSince(timeline, "Bia")).toBeNull();
  });

  it("de quanto em quanto o caso se relê", () => {
    const detail = caseDetail();
    expect(caseRefetchMs(undefined, null)).toBe(60_000);
    expect(caseRefetchMs(detail, null)).toBe(60_000);
    expect(caseRefetchMs(caseDetail({ case: { tab: "CLOSED" } }), null)).toBe(false);
    const pending = { at: "2026-12-29T17:00:00.000Z", byName: "Ana", mine: false };
    expect(caseRefetchMs(caseDetail({ pendingDecision: pending }), null)).toBe(5_000);
    const gone = new AxiosError("x", "ERR", undefined, undefined, {
      status: 404,
      statusText: "",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { error: { code: "CASE_NOT_FOUND" } },
    });
    expect(caseRefetchMs(detail, gone)).toBe(false);
  });

  it("a linha sai da lista quando o caso sai da situação dela", () => {
    const filters = DEFAULT_CASE_FILTERS;
    expect(belongsToList(caseItem(), filters)).toBe(true);
    expect(belongsToList(caseItem({ tab: "CLOSED" }), filters)).toBe(false);
    expect(belongsToList(caseItem({ isLegacy: true }), filters)).toBe(false);
    expect(belongsToList(caseItem({ isLegacy: true }), { ...filters, legacy: true })).toBe(true);
    expect(belongsToList(caseItem(), { ...filters, legacy: true })).toBe(false);
    const owned = caseItem({ owner: { adminId: "adm-1", name: "Ana" } });
    expect(belongsToList(owned, { ...filters, owner: "none" })).toBe(false);
    expect(belongsToList(owned, { ...filters, owner: "me" })).toBe(true);
    expect(
      belongsToList(caseItem({ tab: "CLOSED", isLegacy: true }), { ...filters, tab: "CLOSED" }),
    ).toBe(true);
  });

  it("a linha também sai quando o caso muda de assunto ou de pergunta", () => {
    const penalty = { ...DEFAULT_CASE_FILTERS, group: "PENALTY" as const };
    const topic = { ...penalty, topic: "DISAGREES" as const };
    const item = (over: Parameters<typeof caseItem>[0] = {}) =>
      caseItem({ stage: "PENALTY", topic: "DISAGREES", ...over });

    expect(belongsToList(item(), penalty)).toBe(true);
    expect(belongsToList(item({ stage: "MONEY", topic: "REFUND" }), penalty)).toBe(false);
    expect(belongsToList(item({ topic: "TALK" }), penalty)).toBe(true);

    expect(belongsToList(item(), topic, item())).toBe(true);
    expect(belongsToList(item({ topic: "TALK" }), topic, item())).toBe(false);
    // Nos Antigos e em Resolvidos, igual.
    const old = { isLegacy: true, topic: "TALK" as const };
    expect(belongsToList(item(old), { ...topic, legacy: true })).toBe(false);
    expect(belongsToList(item({ ...old, tab: "CLOSED" }), { ...topic, tab: "CLOSED" })).toBe(false);
  });

  it("caso sem pergunta: com a API de antes a linha fica; se ele tinha uma e perdeu, sai", () => {
    const filters = {
      ...DEFAULT_CASE_FILTERS,
      group: "PENALTY" as const,
      topic: "DISAGREES" as const,
    };
    const none = caseItem({ stage: "PENALTY", topic: null });
    expect(belongsToList(none, filters)).toBe(true);
    expect(belongsToList(none, filters, none)).toBe(true);
    // "Conferência de decisão" fica só no assunto.
    expect(belongsToList(none, filters, { ...none, topic: "DISAGREES" })).toBe(false);
  });

  it("código do endereço: só o que parece um código", () => {
    expect(idFromSearch("?caso=abc-123", "caso")).toBe("abc-123");
    expect(idFromSearch("?caso=<x>", "caso")).toBeNull();
    expect(idFromSearch("", "caso")).toBeNull();
  });
});
