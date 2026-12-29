import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";

import { caseChoice } from "./cases.test-fixtures";
import { caseProblemOf, type CaseProblem } from "./cases-presentation";
import {
  INITIAL_DECISION,
  decisionReducer,
  detailsFor,
  missingDetail,
  type DecisionAction,
} from "./use-case-decision";

const httpError = (status: number, code: string, extra: object = {}) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message: "Frase da API.", ...extra } },
  });

const reply = caseChoice({ choice: "REQUEST_REPLY", amountInCents: null });
const close = caseChoice({ choice: "REQUEST_CLOSE", amountInCents: null });
const retry = caseChoice({ choice: "RETRY_WITHDRAWAL", fields: ["WITHDRAWAL_NOT_SENT"] });
const run = (...actions: DecisionAction[]) => actions.reduce(decisionReducer, INITIAL_DECISION);
const pick = (option = reply): DecisionAction => ({
  type: "pick",
  option,
  version: 1,
  newId: "id-1",
});

describe("o texto interno nunca vira mensagem", () => {
  it("cada campo guarda o seu texto", () => {
    const model = run(
      pick(close),
      { type: "note", note: "Só para a equipe." },
      pick(reply),
    );
    expect(model).toMatchObject({ note: "Só para a equipe.", message: "" });
    const back = decisionReducer(model, { type: "note", note: "Oi, Ana.", reply: true });
    expect(back).toMatchObject({ note: "Só para a equipe.", message: "Oi, Ana." });
  });

  it.each(["accept", "settled"] as const)(
    "depois de %s, sem nada marcado, o texto segue no campo em que foi escrito",
    (type) => {
      const before = run(pick(close), { type: "note", note: "Só para a equipe." });
      const model = decisionReducer(
        type === "settled" ? { ...before, state: { kind: "applying" } } : before,
        { type },
      );
      expect(model.picked).toBeNull();
      expect(decisionReducer(model, pick(reply))).toMatchObject({
        note: "Só para a equipe.",
        message: "",
      });
    },
  );
});

describe("saque sem resposta da Woovi", () => {
  it("sem a confirmação falta o campo; com ela, vai no envio", () => {
    expect(missingDetail(retry, {})).toEqual({
      field: "withdrawalNotSent",
      text: "Confirme que o saque não saiu.",
    });
    const details = { withdrawalNotSentConfirmed: true };
    expect(missingDetail(retry, details)).toBeNull();
    expect(detailsFor(retry, details)).toEqual(details);
    expect(detailsFor(caseChoice({ choice: "REISSUE_NOTE" }), details)).toBeUndefined();
  });

  it("recusa do banco desmarca a confirmação: a conferência antiga não vale", () => {
    const problem: CaseProblem = caseProblemOf(
      httpError(409, "CASE_OWNER_REFUSED"),
      true,
      "decision",
    );
    const model = run(
      pick(retry),
      { type: "details", option: retry, details: { withdrawalNotSentConfirmed: true } },
      { type: "failed", problem },
    );
    expect(model.details.withdrawalNotSentConfirmed).toBeUndefined();
    expect(model.decisionId).toBeNull();
  });

  it("o erro de campo usa o nome que a API manda", () => {
    const problem = caseProblemOf(
      httpError(422, "CASE_FIELD_REQUIRED", { field: "withdrawalNotSentConfirmed" }),
      true,
      "decision",
    );
    expect(problem.field).toBe("withdrawalNotSent");
  });
});
