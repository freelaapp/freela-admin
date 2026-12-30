"use client";

import { useReducer, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import {
  decideCase,
  type CaseChoiceView,
  type CaseDecisionBody,
  type CaseDecisionOutcome,
  type CaseGroup,
  type DecisionDetails,
} from "../infrastructure/cases-api";
import { caseProblemOf, type CaseProblem } from "./cases-presentation";
import {
  CASE_COUNTS_KEY,
  CASE_DETAIL_KEY,
  refreshPenaltyScreens,
  showSavedCase,
} from "./use-cases";

export type DecisionState =
  | { kind: "editing"; problem: CaseProblem | null }
  | { kind: "sending"; body: CaseDecisionBody; retrying: boolean }
  /** Sem resposta: não se sabe se valeu. Campos travados, e só se repete o mesmo pedido. */
  | { kind: "unknown"; problem: CaseProblem; body: CaseDecisionBody }
  | { kind: "applying" }
  | { kind: "done"; outcome: CaseDecisionOutcome | null };

/** O que a pessoa leu quando marcou: é o que vai no envio. */
export interface PickedChoice {
  choice: string;
  signalId: string | null;
  version: number;
  amountInCents: number | null;
}

export interface DecisionModel {
  state: DecisionState;
  picked: PickedChoice | null;
  /** O texto interno ("O que você conferiu?"). */
  note: string;
  /** A resposta que a PESSOA lê. Outro campo, para o texto interno nunca virar mensagem. */
  message: string;
  details: DecisionDetails;
  /** O texto do botão do prazo marcado: se a data mudar, não se envia. */
  daysLabel: string | null;
  decisionId: string | null;
  decisionKey: string | null;
}

export type DecisionAction =
  | { type: "pick"; option: CaseChoiceView; version: number; newId: string }
  /** `reply` = escrito no campo da mensagem, e não no do texto interno. */
  | { type: "note"; note: string; reply?: boolean }
  | { type: "details"; details: DecisionDetails; option: CaseChoiceView }
  | { type: "send"; body: CaseDecisionBody }
  | { type: "failed"; problem: CaseProblem }
  | { type: "answered"; outcome: CaseDecisionOutcome | null }
  | { type: "settled" }
  | { type: "accept" }
  | { type: "reset" };

const EDITING: DecisionState = { kind: "editing", problem: null };
export const INITIAL_DECISION: DecisionModel = {
  state: EDITING,
  picked: null,
  note: "",
  message: "",
  details: {},
  daysLabel: null,
  decisionId: null,
  decisionKey: null,
};

const STILL_UNKNOWN =
  "Não sabemos se a primeira tentativa valeu. Toque em Tentar de novo: se já valeu, mostramos o resultado e nada é repetido.";

/** Desmarca o que é de marcar. O texto escrito fica. */
const textOnly = ({ providerSaid }: DecisionDetails): DecisionDetails =>
  providerSaid ? { providerSaid } : {};

const has = (option: CaseChoiceView, field: string) => option.fields.includes(field);
const talked = (result: DecisionDetails["contactResult"]) =>
  result === "CALL" || result === "WHATSAPP";

/** O que vai no envio: só o que a opção pede, e nunca um texto que ficou escondido. */
export function detailsFor(
  option: CaseChoiceView,
  details: DecisionDetails,
): DecisionDetails | undefined {
  const sent: DecisionDetails = {};
  if (has(option, "SUSPENSION_DAYS")) sent.suspensionDays = details.suspensionDays;
  if (has(option, "CONTACT_RESULT")) sent.contactResult = details.contactResult;
  const said = details.providerSaid?.trim();
  if (has(option, "PROVIDER_SAID") && talked(details.contactResult) && said) {
    sent.providerSaid = said;
  }
  if (has(option, "LIFT_REASON")) sent.liftReason = details.liftReason;
  if (has(option, "WITHDRAWAL_NOT_SENT")) {
    sent.withdrawalNotSentConfirmed = details.withdrawalNotSentConfirmed;
  }
  return Object.keys(sent).length > 0 ? sent : undefined;
}

/** O primeiro campo obrigatório sem resposta, com a mesma frase da API. */
export function missingDetail(option: CaseChoiceView, details: DecisionDetails) {
  if (
    has(option, "SUSPENSION_DAYS") &&
    !option.suspensionOptions.some((o) => o.days === details.suspensionDays)
  ) {
    return { field: "suspensionDays" as const, text: "Escolha por quanto tempo." };
  }
  if (has(option, "CONTACT_RESULT") && !details.contactResult) {
    return { field: "contactResult" as const, text: "Diga se falou com a pessoa." };
  }
  if (has(option, "LIFT_REASON") && !details.liftReason) {
    return { field: "liftReason" as const, text: "Diga por que tirar a suspensão." };
  }
  if (has(option, "WITHDRAWAL_NOT_SENT") && !details.withdrawalNotSentConfirmed) {
    return { field: "withdrawalNotSent" as const, text: "Confirme que o saque não saiu." };
  }
  return null;
}

function failed(model: DecisionModel, problem: CaseProblem): DecisionModel {
  const { state } = model;
  // Depois de uma tentativa sem resposta, só outra falta de resposta (ou de internet) mantém a
  // dúvida. Qualquer resposta da API destrava. Em "unknown" só chega a falha de quem nem enviou.
  if (state.kind === "unknown" || (state.kind === "sending" && state.retrying && problem.unknown)) {
    const lead = problem.code === null ? "Ainda sem resposta." : "Não deu para conferir agora.";
    const offline = "Você está sem internet. Nada foi enviado agora.";
    const text = `${state.kind === "unknown" ? offline : lead} ${STILL_UNKNOWN}`;
    return {
      ...model,
      state: {
        kind: "unknown",
        body: state.body,
        problem: { ...problem, text, actions: ["retry"], unknown: true },
      },
    };
  }
  if (problem.unknown && state.kind === "sending") {
    return { ...model, state: { kind: "unknown", problem, body: state.body } };
  }
  if (problem.code === "CASE_DECISION_IN_PROGRESS") {
    return { ...model, state: { kind: "applying" } };
  }
  const refused = problem.decisionId === "new";
  return {
    ...model,
    decisionId: refused ? null : model.decisionId,
    // Recusa do banco: o saque pode ter outra situação agora, e a conferência feita antes não vale.
    details: refused ? { ...model.details, withdrawalNotSentConfirmed: undefined } : model.details,
    state: { kind: "editing", problem },
  };
}

export function decisionReducer(model: DecisionModel, action: DecisionAction): DecisionModel {
  const editing = model.state.kind === "editing";
  switch (action.type) {
    case "pick": {
      if (!editing) return model;
      const { choice, signalId, amountInCents } = action.option;
      const key = `${choice}:${signalId}`;
      const same = key === model.decisionKey && model.decisionId !== null;
      // Outra falta ou outra opção: o que foi marcado não vale como resposta desta.
      const changed =
        !!model.picked && (model.picked.signalId !== signalId || model.picked.choice !== choice);
      return {
        ...model,
        state: EDITING,
        details: changed ? textOnly(model.details) : model.details,
        daysLabel: changed ? null : model.daysLabel,
        // A versão é a da primeira marcação: versão nova só entra por "Ver como ficou".
        picked: {
          choice,
          signalId,
          amountInCents,
          version: model.picked?.version ?? action.version,
        },
        decisionId: same ? model.decisionId : action.newId,
        decisionKey: key,
      };
    }
    case "note":
      if (!editing) return model;
      return action.reply ? { ...model, message: action.note } : { ...model, note: action.note };
    case "details": {
      if (!editing) return model;
      const { details, option } = action;
      const sameDays = details.suspensionDays === model.details.suspensionDays;
      const picked = option.suspensionOptions.find((o) => o.days === details.suspensionDays);
      return {
        ...model,
        state: EDITING,
        details,
        daysLabel: sameDays ? model.daysLabel : (picked?.confirmLabel ?? null),
      };
    }
    case "send":
      return {
        ...model,
        decisionId: action.body.clientDecisionId,
        state: { kind: "sending", body: action.body, retrying: model.state.kind === "unknown" },
      };
    case "failed":
      return failed(model, action.problem);
    case "answered":
      return { ...model, state: { kind: "done", outcome: action.outcome } };
    case "settled":
      // Quem estava aplicando terminou: a escolha antiga não vale mais; o texto e o código ficam.
      return model.state.kind === "applying"
        ? { ...model, state: EDITING, picked: null, details: textOnly(model.details) }
        : model;
    case "accept":
      return { ...model, state: EDITING, picked: null, details: textOnly(model.details) };
    case "reset":
      return INITIAL_DECISION;
  }
}

const KEPT = "Confira antes de decidir. O que você escreveu continua aqui.";

/** A tela mudou depois que a pessoa marcou: não se envia o que ela não leu. */
export function staleReason(
  model: DecisionModel,
  version: number,
  options: CaseChoiceView[],
): string | null {
  const { state, picked } = model;
  if (state.kind !== "editing" || !picked) return null;
  const option = options.find(
    (o) => o.choice === picked.choice && o.signalId === picked.signalId,
  );
  if (picked.version !== version || !option?.enabled) {
    return `Este caso mudou desde que você marcou a resposta. ${KEPT}`;
  }
  const days = has(option, "SUSPENSION_DAYS") ? model.details.suspensionDays : undefined;
  const term = option.suspensionOptions.find((o) => o.days === days);
  if (days !== undefined && term?.confirmLabel !== model.daysLabel) {
    return `A data da suspensão mudou desde que você marcou. ${KEPT}`;
  }
  return option.amountInCents === picked.amountInCents
    ? null
    : `O valor mudou desde que você marcou a resposta. ${KEPT}`;
}

/**
 * A decisão de uma etapa. Sem `useMutation`, como nas outras gravações: ele seguraria o pedido sem
 * internet e mandaria depois. Nada se repete sozinho.
 */
export function useCaseDecision(input: {
  caseId: string;
  stage: CaseGroup;
  version: number;
  /** A decisão valeu: chamado antes de o caso novo chegar à tela. */
  onDecided?: () => void;
}) {
  const { caseId, stage, version, onDecided } = input;
  const queryClient = useQueryClient();
  const [model, dispatch] = useReducer(decisionReducer, INITIAL_DECISION);
  const busy = useRef(false);
  const reload = () =>
    queryClient.invalidateQueries({ queryKey: [...CASE_DETAIL_KEY, caseId] });
  /** Presença também: marcar "Faltou" cria a falta. */
  const refreshOwners = () => {
    if (stage === "PENALTY" || stage === "PRESENCE") refreshPenaltyScreens(queryClient);
  };

  const send = async (body: CaseDecisionBody) => {
    if (busy.current) return;
    if (!navigator.onLine) {
      dispatch({ type: "failed", problem: caseProblemOf(null, false, "decision") });
      return;
    }
    busy.current = true;
    dispatch({ type: "send", body });
    try {
      const { outcome, detail } = await decideCase(caseId, body);
      onDecided?.();
      dispatch({ type: "answered", outcome });
      // A tela de Solicitações guarda a conversa: a mesma chave de `use-support-requests`.
      if (stage === "CONVERSATION") {
        void queryClient.invalidateQueries({ queryKey: ["admin", "support-requests"] });
      }
      refreshOwners();
      if (detail) await showSavedCase(queryClient, caseId, detail);
      else void reload();
      void queryClient.invalidateQueries({ queryKey: CASE_COUNTS_KEY });
    } catch (err) {
      const problem = caseProblemOf(err, true, "decision");
      dispatch({ type: "failed", problem });
      // Sem resposta, a decisão pode ter valido.
      if (problem.unknown) refreshOwners();
      // A recusa do dono já subiu a versão do caso: sem reler, o segundo clique daria "mudou".
      if (problem.code === "CASE_NOT_FOUND" || problem.code === "CASE_OWNER_REFUSED") {
        void reload();
      }
      if (problem.code === "CASE_DECISION_IN_PROGRESS") {
        await reload();
        dispatch({ type: "settled" });
      }
    } finally {
      busy.current = false;
    }
  };

  return {
    model,
    pick: (option: CaseChoiceView) =>
      dispatch({ type: "pick", option, version, newId: crypto.randomUUID() }),
    write: (note: string, reply?: boolean) => dispatch({ type: "note", note, reply }),
    fill: (option: CaseChoiceView, details: DecisionDetails) =>
      dispatch({ type: "details", details, option }),
    submit: (option: CaseChoiceView) => {
      const picked = model.picked;
      if (!picked) return;
      const details = detailsFor(option, model.details);
      void send({
        stage,
        choice: picked.choice,
        ...(picked.signalId ? { signalId: picked.signalId } : {}),
        note: !option.needsNote
          ? ""
          : (option.choice === "REQUEST_REPLY" ? model.message : model.note).trim(),
        expectedVersion: picked.version,
        clientDecisionId: model.decisionId ?? crypto.randomUUID(),
        shownAmountInCents: picked.amountInCents,
        ...(details ? { details } : {}),
      });
    },
    retry: () => {
      if (model.state.kind === "unknown") void send(model.state.body);
    },
    /** "Ver como ficou": relê, desmarca a escolha e guarda o texto. */
    accept: async () => {
      await reload();
      dispatch({ type: "accept" });
    },
    reset: () => dispatch({ type: "reset" }),
  };
}

export type CaseDecision = ReturnType<typeof useCaseDecision>;
