import { describe, expect, it } from "vitest";

import { caseChoice } from "./cases.test-fixtures";
import {
  INITIAL_DECISION,
  decisionReducer,
  detailsFor,
  missingDetail,
  staleReason,
  type DecisionModel,
} from "./use-case-decision";

const days = (label = "Suspender por 7 dias, até 05/01") => ({
  days: 7,
  label: "7 dias, até 05/01",
  penalty: "Não se candidata até 05/01.",
  confirmLabel: label,
});
const suspend = caseChoice({
  choice: "SUSPEND",
  amountInCents: null,
  fields: ["SUSPENSION_DAYS", "CONTACT_RESULT", "PROVIDER_SAID"],
  suspensionOptions: [days()],
});
const keep = caseChoice({
  choice: "KEEP_SUSPENSION",
  amountInCents: null,
  fields: ["CONTACT_RESULT", "PROVIDER_SAID"],
});
const lift = caseChoice({
  choice: "LIFT_SUSPENSION",
  signalId: "sig-2",
  amountInCents: null,
  fields: ["LIFT_REASON"],
});

const pick = (model: DecisionModel, option = suspend) =>
  decisionReducer(model, { type: "pick", option, version: 1, newId: "id-1" });
const fill = (model: DecisionModel, details: DecisionModel["details"], option = suspend) =>
  decisionReducer(model, { type: "details", details, option });
const filled = () =>
  fill(pick(INITIAL_DECISION), {
    suspensionDays: 7,
    contactResult: "CALL",
    providerSaid: " Avisou a gerente. ",
  });

describe("o que vai junto da decisão de Punição", () => {
  it("só os campos que a opção pede", () => {
    const { details } = filled();
    expect(detailsFor(suspend, details)).toEqual({
      suspensionDays: 7,
      contactResult: "CALL",
      providerSaid: "Avisou a gerente.",
    });
    expect(detailsFor(keep, details)).toEqual({
      contactResult: "CALL",
      providerSaid: "Avisou a gerente.",
    });
    expect(detailsFor(caseChoice(), details)).toBeUndefined();
  });

  it("o que a pessoa disse só vai se houve conversa e há texto", () => {
    const said = { providerSaid: "Texto escondido." };
    for (const contactResult of ["NO_ANSWER", "NOT_TRIED"] as const) {
      expect(detailsFor(keep, { ...said, contactResult })).toEqual({ contactResult });
    }
    expect(detailsFor(keep, { contactResult: "WHATSAPP", providerSaid: "  " })).toEqual({
      contactResult: "WHATSAPP",
    });
  });

  it("diz o primeiro campo que falta", () => {
    expect(missingDetail(suspend, {})?.field).toBe("suspensionDays");
    expect(missingDetail(suspend, { suspensionDays: 7 })?.field).toBe("contactResult");
    expect(missingDetail(suspend, { suspensionDays: 30, contactResult: "CALL" })?.field).toBe(
      "suspensionDays",
    );
    expect(missingDetail(suspend, { suspensionDays: 7, contactResult: "CALL" })).toBeNull();
    expect(missingDetail(lift, {})?.field).toBe("liftReason");
  });

  it("mudar um campo não troca o código da decisão", () => {
    const model = filled();
    expect(model.decisionId).toBe("id-1");
    expect(model.picked?.version).toBe(1);
  });

  it("trocar de pendência desmarca as respostas e guarda o texto", () => {
    expect(pick(filled(), lift).details).toEqual({ providerSaid: " Avisou a gerente. " });
    expect(pick(filled(), keep).details).toEqual({ providerSaid: " Avisou a gerente. " });
  });

  it("'Ver como ficou' e o fim da decisão de outra pessoa desmarcam tudo", () => {
    const applying: DecisionModel = { ...filled(), state: { kind: "applying" } };
    for (const model of [
      decisionReducer(filled(), { type: "accept" }),
      decisionReducer(applying, { type: "settled" }),
    ]) {
      expect(model.picked).toBeNull();
      expect(model.details).toEqual({ providerSaid: " Avisou a gerente. " });
    }
  });

  it("campo não muda com o pedido no ar", () => {
    const sending = decisionReducer(filled(), {
      type: "send",
      body: {
        stage: "PENALTY",
        choice: "SUSPEND",
        note: "",
        expectedVersion: 1,
        clientDecisionId: "id-1",
        shownAmountInCents: null,
      },
    });
    expect(fill(sending, {}).details).toEqual(filled().details);
  });

  it("data da suspensão que mudou depois de marcada não é enviada", () => {
    const later = { ...suspend, suspensionOptions: [days("Suspender por 7 dias, até 06/01")] };
    expect(staleReason(filled(), 1, [suspend])).toBeNull();
    expect(staleReason(filled(), 1, [later])).toContain("A data da suspensão mudou");
  });
});

describe("trocar de opção na mesma falta", () => {
  it("nada do que foi marcado na outra opção volta marcado", () => {
    const model = pick(pick(filled(), keep), suspend);
    expect(model.details).toEqual({ providerSaid: " Avisou a gerente. " });
    expect(model.daysLabel).toBeNull();
  });

  it("marcar de novo a mesma opção não limpa nada", () => {
    const model = filled();
    const again = pick(model);
    expect(again.details).toEqual(model.details);
    expect(again.daysLabel).toBe(model.daysLabel);
  });
});
