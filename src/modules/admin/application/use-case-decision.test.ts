import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";

import { caseChoice } from "./cases.test-fixtures";
import { caseProblemOf, legendOf } from "./cases-presentation";
import {
  INITIAL_DECISION,
  decisionReducer,
  staleReason,
  type DecisionAction,
  type DecisionModel,
} from "./use-case-decision";

const httpError = (status: number, code?: string) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message: "Frase da API." } } : {},
  });

const body = {
  stage: "PRESENCE" as const,
  choice: "NO_SHOW",
  note: "Falei com a empresa.",
  expectedVersion: 1,
  clientDecisionId: "id-1",
  shownAmountInCents: 14915,
};
const run = (...actions: DecisionAction[]) => actions.reduce(decisionReducer, INITIAL_DECISION);
const pick = (newId: string, choice = "NO_SHOW", version = 1): DecisionAction => ({
  type: "pick",
  option: caseChoice({ choice }),
  version,
  newId,
});
const fail = (err: unknown, sent = true): DecisionAction => ({
  type: "failed",
  problem: caseProblemOf(err, sent, "decision"),
});
const sent = (...more: DecisionAction[]) =>
  run(pick("id-1"), { type: "send", body }, ...more);
const kind = (model: DecisionModel) => model.state.kind;

describe("o estado da decisão (tabela 9.4)", () => {
  it("marcou uma opção: nasce o código, com a versão e o valor lidos", () => {
    const model = run(pick("id-1"));
    expect(model.decisionId).toBe("id-1");
    expect(model.picked).toMatchObject({ choice: "NO_SHOW", version: 1, amountInCents: 14915 });
  });

  it("mudou de opção: código novo", () => {
    expect(run(pick("id-1"), pick("id-2", "ATTENDED")).decisionId).toBe("id-2");
  });

  it("mudou só o texto: o mesmo código", () => {
    const model = run(pick("id-1"), { type: "note", note: "abc" }, pick("id-2"));
    expect(model.decisionId).toBe("id-1");
    expect(model.note).toBe("abc");
  });

  it.each([
    ["sem resposta", new AxiosError("caiu")],
    ["500", httpError(500)],
  ])("%s: o mesmo código, tudo travado e o pedido guardado", (_name, err) => {
    const model = sent(fail(err));
    expect(model.state).toMatchObject({ kind: "unknown", body });
    expect(model.decisionId).toBe("id-1");
    expect(decisionReducer(model, pick("id-2", "ATTENDED"))).toBe(model);
    expect(decisionReducer(model, { type: "note", note: "outro" })).toBe(model);
  });

  it("depois de sem resposta, outra tentativa sem resposta continua sem saber", () => {
    for (const err of [httpError(500), httpError(502), new AxiosError("caiu")]) {
      const model = sent(fail(new AxiosError("caiu")), { type: "send", body }, fail(err));
      expect(kind(model)).toBe("unknown");
    }
    const offline = sent(fail(new AxiosError("caiu")), fail(null, false));
    expect(kind(offline)).toBe("unknown");
    expect(offline.state).toMatchObject({
      problem: { text: expect.stringContaining("Não sabemos se a primeira tentativa valeu") },
    });
  });

  it.each([
    [401, undefined],
    [429, undefined],
    [404, "FEATURE_DISABLED"],
    [400, "BAD_REQUEST"],
  ])("depois de sem resposta, um %i %s é resposta: destrava e não fala em dúvida", (status, code) => {
    const model = sent(
      fail(new AxiosError("caiu")),
      { type: "send", body },
      fail(httpError(status, code)),
    );
    expect(model.state).toMatchObject({
      kind: "editing",
      problem: { actions: ["reload"], unknown: false },
    });
    expect(model.state).not.toMatchObject({
      problem: { text: expect.stringContaining("Não sabemos se") },
    });
    expect(model.decisionId).toBe("id-1");
  });

  it("depois de sem resposta, a resposta da Central destrava", () => {
    const model = sent(
      fail(new AxiosError("caiu")),
      { type: "send", body },
      fail(httpError(409, "CASE_CHANGED")),
    );
    expect(kind(model)).toBe("editing");
  });

  it("decisão em andamento: o mesmo código", () => {
    const model = sent(fail(httpError(409, "CASE_DECISION_IN_PROGRESS")));
    expect(kind(model)).toBe("applying");
    expect(model.decisionId).toBe("id-1");
    const settled = decisionReducer(model, { type: "settled" });
    expect(kind(settled)).toBe("editing");
    expect(settled.picked).toBeNull();
    expect(settled.decisionId).toBe("id-1");
  });

  it("o dono recusou: código novo, mesmo marcando a mesma opção", () => {
    const model = sent(fail(httpError(409, "CASE_OWNER_REFUSED")));
    expect(model.decisionId).toBeNull();
    expect(model.note).toBe("");
    expect(decisionReducer(model, pick("id-2")).decisionId).toBe("id-2");
  });

  it.each(["CASE_CHANGED", "CASE_CHOICE_BLOCKED", "CASE_AMOUNT_CHANGED"])(
    "%s: o mesmo código",
    (code) => {
      expect(sent(fail(httpError(409, code))).decisionId).toBe("id-1");
    },
  );

  it("Ver como ficou desmarca, guarda o texto e aceita a versão nova", () => {
    const model = run(
      pick("id-1"),
      { type: "note", note: "Falei com a empresa." },
      { type: "accept" },
    );
    expect(model.picked).toBeNull();
    expect(model.note).toBe("Falei com a empresa.");
    expect(decisionReducer(model, pick("id-2", "NO_SHOW", 3)).picked?.version).toBe(3);
  });

  it("com o formulário começado, remarcar não aceita a versão nova calado", () => {
    expect(run(pick("id-1"), pick("id-2", "ATTENDED", 2)).picked?.version).toBe(1);
  });

  it("diz quando o que foi lido mudou", () => {
    const model = run(pick("id-1"));
    expect(staleReason(model, 1, [caseChoice()])).toBeNull();
    expect(staleReason(model, 2, [caseChoice()])).toMatch(/Este caso mudou/);
    expect(staleReason(model, 1, [caseChoice({ amountInCents: 1 })])).toMatch(/O valor mudou/);
    expect(staleReason(model, 1, [caseChoice({ enabled: false })])).toMatch(/Este caso mudou/);
    expect(staleReason(model, 1, [])).toMatch(/Este caso mudou/);
    // Enviando, a versão sobe por causa do próprio pedido.
    expect(staleReason(sent(), 2, [caseChoice()])).toBeNull();
  });
});

describe("perguntas e recusas da decisão", () => {
  it.each([
    [["CONTEST_DENIED", "CONTEST_ACCEPTED"], "O freelancer discorda. A punição fica?"],
    [["KEEP_SUSPENSION"], "O que fazer com esta falta?"],
    [["POINTS_ONLY"], "O que fazer com esta falta?"],
    [["WARNING"], "O que fazer com esta falta?"],
    [["SUSPEND"], "O que fazer com esta falta?"],
    [["NOT_A_FAULT"], "O que fazer com esta falta?"],
    [["TALK_DONE", "LIFT_SUSPENSION"], "Já conversou com o freelancer?"],
    [["LIFT_SUSPENSION"], "Já conversou com o freelancer?"],
    [["STAFFING_SOLVED"], "A vaga foi resolvida?"],
    [["STAFFING_NOT_SOLVED"], "A vaga foi resolvida?"],
    [["STAFFING_COMPANY_CANCELLED"], "A vaga foi resolvida?"],
    [["RETRY_WITHDRAWAL"], "O que fazer com o saque?"],
    [["REISSUE_NOTE"], "O que fazer com a nota?"],
    [["REQUEST_REPLY", "REQUEST_CLOSE"], "O que fazer com este pedido?"],
    [["REQUEST_CLOSE"], "O que fazer com este pedido?"],
    [["ATTENDED", "NO_SHOW"], "O freelancer foi?"],
    [["NOT_ARRIVED_CONFIRMED", "NOT_ARRIVED_DISMISSED"], "O freelancer foi?"],
    [["COMPANY_CONTEST_ANSWERED"], "Já respondeu a reclamação da empresa?"],
    [["EFFECT_REVIEWED"], "Já conferiu?"],
    [["TEAM_DONE"], "Já conferiu?"],
    [["OUTRA"], "Qual é a resposta?"],
  ])("%s pergunta %s", (choices, legend) => {
    expect(legendOf(choices.map((choice) => caseChoice({ choice })))).toBe(legend);
  });

  it("texto longo demais marca o campo", () => {
    expect(caseProblemOf(httpError(422, "CASE_NOTE_TOO_LONG"), true, "decision")).toMatchObject({
      text: "Frase da API.",
      field: "note",
    });
  });
});
