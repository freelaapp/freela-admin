"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ExternalLink, Lock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { WithdrawalNotSentCheck } from "@/app/(auth)/financeiro/_components/withdrawal-not-sent-check";
import {
  legendOf,
  momentLabel,
  plural,
  sharedEffects,
  stageModeOf,
  todayOf,
  type SharedEffects,
} from "@/modules/admin/application/cases-presentation";
import {
  missingDetail,
  staleReason,
  useCaseDecision,
  type CaseDecision,
} from "@/modules/admin/application/use-case-decision";
import type {
  CaseChoiceView,
  CaseDetail,
  CaseFact,
  CaseSignal,
  CaseStageView,
} from "@/modules/admin/infrastructure/cases-api";
import { cn } from "@/lib/utils";

import { DecisionProblem, FOCUS, LINK_BUTTON, TOUCH } from "../../_components/case-states";
import { TodayLink } from "./case-stage";
import { returnFocus } from "./contact-form";
import {
  ConversationThread,
  PhotoHint,
  withThread,
  type Conversation,
} from "./conversation";
import { EffectList } from "./effect-list";
import { NoteField, shortNote } from "./note-field";
import { PenaltyFields } from "./penalty-fields";
import { ReopenForm } from "./reopen-form";
import { UndoForms } from "./undo-forms";

export interface DecisionPanelProps {
  caseId: string;
  version: number;
  stage: CaseStageView;
  /** Há decisão sendo aplicada: o aviso fica no alto da página. */
  pending: boolean;
  personName: string | null;
  /** O que cada lado disse: a contestação aparece de novo, junto da pergunta. */
  facts: CaseFact[];
  /** Os links do caso: o da vaga aparece na falta de gente, para chamar suplente. */
  links: CaseDetail["links"];
  nextHref: string | null;
  listHref: string;
  /** O lugar do resultado, no alto do caso. Sem ele, o resultado fica na própria etapa. */
  resultSlot: HTMLElement | null;
  onDecided: () => void;
}

const MIN = 10;
/** O texto do "Não chegou" e o da falta de gente vão para a Fila, que aceita menos. */
const maxOf = (choice: string) => (/^(NOT_ARRIVED|STAFFING)_/.test(choice) ? 500 : 1000);
const RED = ["NO_SHOW", "NOT_ARRIVED_CONFIRMED", "SUSPEND"];
const SIDE_SHORTCUTS = ["Falei com a empresa", "Falei com o freelancer", "Ninguém atendeu"];
const CHECKS = ["EFFECT_REVIEWED", "TEAM_DONE"];
const REPLY = "REQUEST_REPLY";
const KEPT_ELSEWHERE = "O que você escreveu ficou guardado na outra opção.";
/** O nome do campo no erro da API e em `choice.fields`. */
const FIELD_NAMES: Record<string, string> = {
  suspensionDays: "SUSPENSION_DAYS",
  contactResult: "CONTACT_RESULT",
  liftReason: "LIFT_REASON",
  withdrawalNotSent: "WITHDRAWAL_NOT_SENT",
};

const keyOf = (o: { choice: string; signalId: string | null }) => `${o.choice}:${o.signalId}`;
/** "Já conversou com ele?" vem depois da falta ou da contestação: a resposta delas pode bastar. */
const LAST = ["TALK_DONE", "LIFT_SUSPENSION"];

/** Uma pergunta por pendência, na ordem de responder. */
function questionsOf(options: CaseChoiceView[]): CaseChoiceView[][] {
  const groups = [...new Set(options.map((o) => o.signalId))].map((signalId) =>
    options.filter((o) => o.signalId === signalId),
  );
  const last = (group: CaseChoiceView[]) => Number(group.every((o) => LAST.includes(o.choice)));
  return groups.sort((a, b) => last(a) - last(b));
}

/** Uma etapa: decidir, ver por que está travada, a última decisão e reabrir. */
export function DecisionPanel(props: DecisionPanelProps) {
  const { caseId, version, stage, nextHref, listHref, resultSlot, onDecided } = props;
  const decision = useCaseDecision({ caseId, stage: stage.stage, version, onDecided });
  const done = decision.model.state.kind === "done" ? decision.model.state : null;
  const reopen = stage.choices.find((c) => c.choice === "REOPEN") ?? null;
  // Chamar suplente ou cancelar é na tela da vaga. O endereço é o que a API mandou.
  const vacancy =
    stage.stage === "STAFFING" && !props.pending && stage.signals.some((s) => s.state === "OPEN")
      ? props.links.find((l) => l.path.startsWith("/jobs?vaga="))
      : undefined;

  return (
    <>
      {done ? (
        resultSlot ? (
          createPortal(
            <div className="border-t border-[#e5e5e5] p-4">
              <Done decision={decision} nextHref={nextHref} listHref={listHref} />
            </div>,
            resultSlot,
          )
        ) : (
          <Done decision={decision} nextHref={nextHref} listHref={listHref} />
        )
      ) : (
        <>
          {vacancy && (
            <Link
              href={vacancy.path}
              target="_blank"
              rel="noopener"
              className={`${LINK_BUTTON} gap-1`}
            >
              Abrir a vaga
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only"> (abre em outra aba)</span>
            </Link>
          )}
          {stage.canDecide &&
            (stage.stage === "CONVERSATION" ? (
              <ConversationThread stage={stage} reading={stageModeOf(stage) === "decide"}>
                {(conversation) => (
                  <Answers {...props} decision={decision} conversation={conversation} vacancy={null} />
                )}
              </ConversationThread>
            ) : (
              <Answers {...props} decision={decision} vacancy={vacancy?.path ?? null} />
            ))}
          {stage.lastDecision && <LastDecision last={stage.lastDecision} />}
        </>
      )}
      {/* Sempre montado: o resultado do "Desfazer" fica mesmo depois que a opção some. */}
      <UndoForms
        caseId={caseId}
        version={version}
        stage={stage}
        hidden={!!done || props.pending}
        nextHref={nextHref}
        listHref={listHref}
      />
      <ReopenForm
        caseId={caseId}
        version={version}
        stage={stage.stage}
        option={reopen}
        nextHref={nextHref}
        listHref={listHref}
      />
    </>
  );
}

function LastDecision({ last }: { last: NonNullable<CaseStageView["lastDecision"]> }) {
  return (
    <div className="space-y-1 text-[#525252]">
      <p>{`Última decisão: ${last.choiceLabel}, por ${last.adminName}, ${momentLabel(last.at, new Date())}`}</p>
      {last.note && <p>&ldquo;{last.note}&rdquo;</p>}
      <EffectList effects={last.effects} />
    </div>
  );
}

/** Depois do clique. Fica até a pessoa sair, mesmo que a releitura feche a etapa. */
function Done(props: { decision: CaseDecision; nextHref: string | null; listHref: string }) {
  const { decision, nextHref, listHref } = props;
  const state = decision.model.state;
  const outcome = state.kind === "done" ? state.outcome : null;
  const box = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLAnchorElement>(null);
  const confirmed = outcome?.result === "CONFIRMED";
  useEffect(() => {
    // Com efeito pela metade a pessoa precisa ler antes de seguir.
    (confirmed ? next.current : title.current)?.focus({ preventScroll: true });
    // A decisão foi dada lá embaixo: a tela sobe até o resultado.
    box.current?.scrollIntoView?.({ block: "center" });
  }, [confirmed]);
  const heading = !outcome ? "Enviado" : confirmed ? "Pronto" : "Ficou faltando uma parte";

  return (
    <div ref={box} className="space-y-3 rounded-lg bg-[#f7f7f7] p-3">
      <div role="status" className="space-y-2">
        <h3 ref={title} tabIndex={-1} className={`rounded text-base font-semibold ${FOCUS}`}>
          {heading}
        </h3>
        {!outcome && (
          <p>
            A decisão foi enviada, mas não conseguimos ler a resposta. Confira o caso antes de fazer
            qualquer outra coisa.
          </p>
        )}
        {outcome && (!confirmed || outcome.effects.length === 0) && <p>{outcome.message}</p>}
        {outcome && <EffectList effects={outcome.effects} />}
        {outcome?.replayed && <p>Esta decisão já tinha sido registrada. Nada foi repetido.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="secondary" className={TOUCH}>
          <Link ref={next} href={nextHref ?? listHref}>
            {nextHref ? "Próximo caso" : "Voltar para a lista"}
          </Link>
        </Button>
        <Button
          variant="outline"
          className={TOUCH}
          onClick={() => {
            decision.reset();
            returnFocus(null);
          }}
        >
          Ver este caso
        </Button>
      </div>
    </div>
  );
}

/** O formulário, as opções travadas, ou só o que a pessoa já tinha escrito. */
function Answers(
  props: DecisionPanelProps & {
    decision: CaseDecision;
    conversation?: Conversation;
    /** A tela da vaga, na falta de gente. */
    vacancy: string | null;
  },
) {
  const { caseId, version, stage, pending, nextHref, listHref, decision, conversation } = props;
  const { model } = decision;
  const { state, note, message, details } = model;
  const answers = stage.choices.filter((c) => c.choice !== "REOPEN" && c.choice !== "UNDO_PENALTY");
  const options = withThread(answers, conversation);
  const mode = stageModeOf(stage);
  const inFlight = state.kind === "sending" || state.kind === "unknown";
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<ReturnType<typeof missingDetail>>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const fieldsId = `campos-${caseId}-${stage.stage}`;

  // Uma pergunta por vez: o caso aceita uma resposta, e marcar a segunda apagava a primeira.
  const [asked, setAsked] = useState<string | null>(null);
  const question = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    if (asked !== null) question.current?.focus();
  }, [asked]);
  const questions = questionsOf(options);
  const pickedKey = model.picked && keyOf(model.picked);
  const answered = questions.find((group) => group.some((o) => keyOf(o) === pickedKey));
  const current =
    (inFlight ? answered : questions.find((group) => String(group[0].signalId) === asked)) ??
    answered ??
    questions.find((group) => group.some((o) => o.enabled)) ??
    questions[0] ??
    [];
  // O que ficou marcado na outra pergunta não vai no envio desta.
  const picked = answered && answered !== current ? null : model.picked;

  // A API recusou um campo: a pessoa vai para ele, que pode estar longe do botão.
  useEffect(() => {
    const refused = state.kind === "editing" ? state.problem?.field : null;
    if (refused === "note") field.current?.focus();
    else if (refused) document.querySelector<HTMLElement>(`#${fieldsId}-${refused} input`)?.focus();
  }, [state, fieldsId]);

  if (pending && !inFlight) return null;
  if (state.kind === "applying") {
    return (
      <p role="status">
        Uma decisão deste caso está sendo aplicada agora. Esta tela se atualiza sozinha.
      </p>
    );
  }

  const option = picked ? options.find((o) => keyOf(o) === keyOf(picked)) : undefined;
  const stale = staleReason(model, version, options);
  const problem = state.kind === "editing" || state.kind === "unknown" ? state.problem : null;
  const form = mode === "decide" || (inFlight && !!picked);
  const needsNote = option?.needsNote ?? false;
  // Opção que fecha sem texto não tem campo; o que já foi escrito fica guardado para as outras.
  // A resposta à pessoa e o texto interno são campos separados: nunca um no lugar do outro.
  const isReply = picked?.choice === REPLY;
  const showNote = !isReply && (form && option ? needsNote : needsNote || !!note);
  const showMessage = picked ? isReply && (form || !!message) : !!message;
  const unconfirmed =
    !!option?.fields.includes("WITHDRAWAL_NOT_SENT") && !details.withdrawalNotSentConfirmed;
  // A opção do outro campo da conversa, para quem tinha escrito lá.
  const otherField =
    form && !inFlight && option && (isReply ? !message && !!note : !note && !!message)
      ? options.find((o) => o.enabled && o.choice === (isReply ? "REQUEST_CLOSE" : REPLY))
      : undefined;
  const finance =
    !pending && !inFlight
      ? stage.signals.filter(
          (s) =>
            s.source === "WITHDRAWAL" &&
            s.state === "OPEN" &&
            s.today &&
            s.today.warning !== undefined,
        )
      : [];
  // Conta anonimizada chega como "Conta excluída": não é nome de ninguém.
  const firstName =
    props.personName && props.personName !== "Conta excluída"
      ? props.personName.split(" ")[0]
      : "o freelancer";
  const needsDays = !!option?.fields.includes("SUSPENSION_DAYS");
  const term = needsDays
    ? option?.suspensionOptions.find((o) => o.days === details.suspensionDays)
    : undefined;

  const submit = () => {
    if (!option?.enabled || stale) return;
    const lacking = missingDetail(option, details);
    setMissing(lacking);
    if (lacking) {
      document.querySelector<HTMLInputElement>(`#${fieldsId}-${lacking.field} input`)?.focus();
      return;
    }
    if (option.needsNote) {
      const reply = option.choice === REPLY;
      const text = (reply ? message : note).trim();
      const max = maxOf(option.choice);
      // A resposta é uma mensagem: uma letra basta.
      let wrong = reply ? (text ? null : "Escreva a mensagem.") : shortNote(text, MIN);
      if (text.length > max) wrong = `Aqui o texto vai até ${max} letras. Encurte.`;
      if (wrong) {
        setError(wrong);
        field.current?.focus();
        return;
      }
    }
    decision.submit(option);
  };
  /** "Ver como ficou": o foco vai para o título da etapa, no alto do que mudou. */
  const accept = async () => {
    await decision.accept();
    document.getElementById(`etapa-${stage.stage}`)?.focus();
  };
  const fieldProblem = missing
    ? missing
    : problem?.field && problem.field !== "note"
      ? { field: problem.field, text: problem.text }
      : null;
  // Campo que a opção não desenha não tem onde aparecer: a frase vai para o aviso geral.
  const atField =
    problem?.field === "note" ||
    (!!problem?.field && !!option?.fields.includes(FIELD_NAMES[problem.field] ?? ""));
  const shown =
    problem && !atField
      ? problem
      : stale
        ? {
            code: null,
            text: stale,
            actions: ["reload" as const],
            decisionId: "keep" as const,
            unknown: false,
            field: null,
            ownerName: null,
          }
        : null;

  const noteField = showNote && (
    <NoteField
      ref={field}
      id={`motivo-${stage.stage}`}
      label="O que você conferiu?"
      hint="Pelo menos 10 letras. Fica no histórico, com o seu nome."
      value={note}
      min={MIN}
      max={maxOf(picked?.choice ?? "")}
      shortcuts={picked && !CHECKS.includes(picked.choice) ? SIDE_SHORTCUTS : []}
      error={problem?.field === "note" ? problem.text : error}
      disabled={!form || inFlight}
      onChange={(value) => {
        setError(null);
        decision.write(value);
      }}
    />
  );
  const person = conversation?.name ?? "a pessoa";
  const messageField = showMessage && (
    <div className="space-y-2">
      <NoteField
        ref={field}
        id={`mensagem-${stage.stage}`}
        label={`Mensagem para ${person}`}
        hint={`${conversation?.name ?? "A pessoa"} vai ler esta mensagem no Freela.`}
        value={message}
        min={1}
        max={1000}
        shortcuts={[]}
        error={problem?.field === "note" ? problem.text : error}
        disabled={!form || inFlight}
        onChange={(value) => {
          setError(null);
          decision.write(value, true);
        }}
      />
      {form && <PhotoHint conversation={conversation} />}
    </div>
  );
  const financeNote = finance.map((signal) => (
    <p key={signal.id}>
      A chave Pix mudou, o saque já saiu ou você pagou por fora?{" "}
      <Link
        href={signal.today!.path}
        target="_blank"
        rel="noopener"
        className="inline-flex min-h-11 items-center underline lg:min-h-0"
      >
        Resolva no Financeiro
        <span className="sr-only"> (abre em outra aba)</span>
      </Link>
      .
    </p>
  ));
  const alert = shown && (
    <DecisionProblem
      problem={shown}
      onRetry={state.kind === "unknown" ? decision.retry : submit}
      onReload={() => void accept()}
      nextHref={nextHref}
      listHref={listHref}
    />
  );

  if (!form) {
    return (
      <>
        {mode === "locked" && <Locked options={options} signals={stage.signals} />}
        {details.providerSaid && (
          <p className="text-[#525252]">
            O que {firstName} disse (você escreveu): &ldquo;{details.providerSaid}&rdquo;
          </p>
        )}
        {noteField}
        {messageField}
        {alert}
      </>
    );
  }

  const others = inFlight ? [] : questions.filter((group) => group !== current);
  const shared = sharedEffects(current);
  // Os fatos não dizem de qual falta são: com duas contestações, o destaque poderia trocar de dono.
  const contests = questions.filter((g) => g[0].choice.startsWith("CONTEST_"));
  const quote = props.facts.find(
    (f) => f.side === "PROVIDER" && f.text.startsWith("Escreveu: "),
  );
  const labelOf = (group: CaseChoiceView[]) =>
    groupLabel(stage.signals.find((s) => s.id === group[0].signalId));
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {quote && contests.length === 1 && current === contests[0] && (
        <p
          data-testid="o-que-ele-escreveu"
          className="rounded-lg border-l-4 border-[#1d1d1b] bg-[#f7f7f7] p-3 font-medium [overflow-wrap:anywhere]"
        >
          {quote.text}
        </p>
      )}
      <fieldset
        ref={question}
        tabIndex={-1}
        aria-describedby={shared.text ? `${fieldsId}-igual` : undefined}
        className={`space-y-2 rounded ${FOCUS}`}
      >
        <legend className="mb-2 font-semibold">{legendOf(current)}</legend>
        {questions.length > 1 && <p className="text-[#525252]">{labelOf(current)}</p>}
        {shared.text && <p id={`${fieldsId}-igual`}>{shared.text}</p>}
        {current.map((o) => (
          <Option
            key={keyOf(o)}
            id={`opcao-${caseId}-${keyOf(o)}`}
            name={`resposta-${stage.stage}`}
            option={o}
            same={shared}
            vacancy={props.vacancy}
            dated={picked && keyOf(picked) === keyOf(o) ? (term?.penalty ?? null) : null}
            signals={stage.signals}
            checked={!!picked && keyOf(picked) === keyOf(o)}
            disabled={!o.enabled || inFlight || !!stale}
            onPick={() => {
              setError(null);
              setMissing(null);
              decision.pick(o);
            }}
          />
        ))}
      </fieldset>
      {others.length > 0 && (
        <div className="space-y-2 rounded-lg bg-[#f7f7f7] p-3">
          <p>
            {`Este caso tem mais ${plural(others.length, "pergunta", "perguntas")}. Responda uma por vez.`}
          </p>
          <div className="flex flex-wrap gap-2">
            {others.map((group) => (
              <Button
                key={String(group[0].signalId)}
                type="button"
                variant="outline"
                className={cn("h-auto whitespace-normal py-2 text-left", TOUCH)}
                onClick={() => {
                  setError(null);
                  setMissing(null);
                  setAsked(String(group[0].signalId));
                }}
              >
                {legendOf(group) === legendOf(current)
                  ? `${legendOf(group)} ${labelOf(group) ?? ""}`
                  : legendOf(group)}
              </Button>
            ))}
          </div>
        </div>
      )}
      {conversation?.locked && conversation.link}
      {option && (
        <PenaltyFields
          id={fieldsId}
          choice={option}
          value={details}
          problemField={fieldProblem?.field ?? null}
          problemText={fieldProblem?.text ?? null}
          personFirstName={firstName}
          disabled={!option.enabled || inFlight || !!stale}
          onChange={(next) => {
            setMissing(null);
            decision.fill(option, next);
          }}
        />
      )}
      {option && option.effects.notice && (
        <div className="space-y-1">
          {!inOption(option) && (
            <p>
              <span className="font-medium">Avisos:</span> {option.effects.notice}
            </p>
          )}
          <p>
            <span className="font-medium">Tem volta?</span> {option.effects.undo}
          </p>
        </div>
      )}
      {option?.fields.includes("WITHDRAWAL_NOT_SENT") && (
        <fieldset disabled={!option.enabled || inFlight || !!stale} className="space-y-2">
          <WithdrawalNotSentCheck
            checked={!!details.withdrawalNotSentConfirmed}
            onChange={(checked) => {
              setMissing(null);
              decision.fill(option, { ...details, withdrawalNotSentConfirmed: checked });
            }}
          />
          {fieldProblem?.field === "withdrawalNotSent" && (
            <p role="alert" className="text-[#b91c1c]">
              {fieldProblem.text}
            </p>
          )}
        </fieldset>
      )}
      {otherField && (
        <p className="flex flex-wrap items-center gap-2 rounded-lg bg-[#fffbeb] p-3">
          {KEPT_ELSEWHERE}
          <Button
            type="button"
            variant="outline"
            className={TOUCH}
            onClick={() => {
              setError(null);
              decision.pick(otherField);
            }}
          >
            Trazer de volta para lá
          </Button>
        </p>
      )}
      {noteField}
      {messageField}
      {(alert || state.kind !== "unknown") && (
        <div
          className={cn(
            "space-y-2",
            // O aviso vai junto do botão: acima da faixa fixa, no celular, ninguém o via.
            (option || alert) &&
              "sticky bottom-[calc(100vh-100dvh)] -mx-4 border-t border-[#e5e5e5] bg-white px-4 py-3 lg:static lg:mx-0 lg:border-0 lg:p-0",
          )}
        >
          {alert && <div className="max-h-[40dvh] overflow-y-auto lg:max-h-none">{alert}</div>}
          {state.kind !== "unknown" && (
            <Button
              type="submit"
              variant={option && RED.includes(option.choice) ? "destructive" : "secondary"}
              className={cn("h-auto w-full whitespace-normal py-2 sm:w-auto", TOUCH)}
              disabled={
                !option?.enabled || !!stale || inFlight || (needsDays && !term) || unconfirmed
              }
            >
              {state.kind === "sending"
                ? "Registrando…"
                : !option
                  ? "Escolha uma resposta"
                  : needsDays
                    ? (term?.confirmLabel ?? "Escolha por quanto tempo")
                    : unconfirmed
                      ? "Confirme que o saque não saiu"
                      : option.confirmLabel}
            </Button>
          )}
        </div>
      )}
      {financeNote}
    </form>
  );
}

/** Várias notas recusadas têm o mesmo nome: a data separa uma da outra. */
function groupLabel(signal: CaseSignal | undefined) {
  if (signal?.source !== "FISCAL_NOTE") return signal?.label;
  return `${signal.label} · ${momentLabel(signal.openedAt, new Date())}`;
}

/** Na falta de gente, o aviso diz o que acontece com a vaga: é a diferença entre as respostas. */
const inOption = (option: CaseChoiceView) => option.choice.startsWith("STAFFING_");

/** O que esta resposta muda: o que é igual em todas foi dito uma vez, acima delas. */
const ownEffects = (option: CaseChoiceView, same?: SharedEffects) => ({
  money: same?.money ? null : option.effects.money,
  penalty: same?.penalty ? null : option.effects.penalty,
  notice: inOption(option) ? option.effects.notice : null,
});

/** As linhas do que acontece; o texto é o da API. `dated` = a frase do prazo escolhido. */
function Effects(props: {
  option: CaseChoiceView;
  same?: SharedEffects;
  id?: string;
  dated?: string | null;
}) {
  const { option, id, dated } = props;
  const { money, penalty, notice } = ownEffects(option, props.same);
  return (
    <>
      {money && <span id={id && `${id}-dinheiro`} className="block">{`Dinheiro: ${money}`}</span>}
      {penalty && (
        <span id={id && `${id}-punicao`} className="block">
          {`Punição: ${penalty}`}
          {dated && <span className="block font-semibold">{dated}</span>}
        </span>
      )}
      {notice && <span id={id && `${id}-avisos`} className="block">{notice}</span>}
    </>
  );
}

function Reason({ id, text }: { id?: string; text: string | null }) {
  if (!text) return null;
  return (
    <span id={id} className="flex gap-2">
      <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

interface OptionProps {
  id: string;
  name: string;
  option: CaseChoiceView;
  same: SharedEffects;
  /** A tela da vaga, na falta de gente. */
  vacancy: string | null;
  signals: CaseSignal[];
  checked: boolean;
  disabled: boolean;
  dated: string | null;
  onPick: () => void;
}

function Option(props: OptionProps) {
  const { id, name, option, same, vacancy, signals, checked, disabled, dated, onPick } = props;
  const { money, penalty, notice } = ownEffects(option, same);
  const reason = option.enabled ? null : option.disabledReason;
  const described = [
    money && `${id}-dinheiro`,
    penalty && `${id}-punicao`,
    notice && `${id}-avisos`,
    reason && `${id}-motivo`,
  ].filter(Boolean);
  const signal = option.disabledPath ? todayOf(option.signalId, signals) : null;
  const warningId = `${id}-aviso`;
  return (
    <div className="rounded-lg border border-[#e5e5e5] has-[:checked]:border-[#1d1d1b]">
      <label className={cn("flex gap-3 p-3", !disabled && "cursor-pointer")}>
        <input
          type="radio"
          name={name}
          className={cn("mt-1 h-4 w-4 shrink-0 accent-[#1d1d1b]", FOCUS)}
          aria-labelledby={`${id}-nome`}
          aria-describedby={described.join(" ") || undefined}
          checked={checked}
          disabled={disabled}
          onChange={onPick}
        />
        <span className="space-y-1">
          <span id={`${id}-nome`} className="block font-semibold">
            {option.label}
          </span>
          <Effects option={option} same={same} id={id} dated={dated} />
          <Reason id={`${id}-motivo`} text={reason} />
        </span>
      </label>
      {vacancy && option.choice === "STAFFING_COMPANY_CANCELLED" && (
        <Link
          href={vacancy}
          target="_blank"
          rel="noopener"
          className={`${LINK_BUTTON} gap-1 px-3 pb-2`}
        >
          Abrir a vaga para cancelar
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only"> (abre em outra aba)</span>
        </Link>
      )}
      {signal?.today && option.disabledPath && (
        <div className="space-y-1 px-3 pb-3">
          {signal.today.warning && (
            <p id={warningId} className="rounded-lg bg-[#fffbeb] p-3">
              {signal.today.warning}
            </p>
          )}
          <Link
            href={option.disabledPath}
            target="_blank"
            rel="noopener"
            aria-describedby={signal.today.warning ? warningId : undefined}
            className={`${LINK_BUTTON} gap-1`}
          >
            Decidir lá
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only"> (abre em outra aba)</span>
          </Link>
        </div>
      )}
    </div>
  );
}

/**
 * Nada se decide aqui. Se TODAS têm para onde ir (chave desligada ou outra pessoa na vaga), o link
 * vem em cima, com o aviso. Se alguma não tem, nenhum atalho: ele furaria a trava.
 */
function Locked({ options, signals }: { options: CaseChoiceView[]; signals: CaseSignal[] }) {
  const elsewhere = options.every((o) => o.disabledPath);
  const list = (
    <ul className="space-y-2">
      {options.map((o) => (
        <li key={keyOf(o)} className="space-y-1 rounded-lg border border-[#e5e5e5] p-3">
          <span className="block font-semibold">{o.label}</span>
          <span className="block">
            <Effects option={o} />
          </span>
          {!elsewhere && <Reason text={o.disabledReason} />}
        </li>
      ))}
    </ul>
  );
  if (!elsewhere) return list;

  const reasons = [...new Set(options.map((o) => o.disabledReason).filter(Boolean))];
  const links = new Map<string, CaseSignal>();
  for (const o of options) {
    const signal = todayOf(o.signalId, signals);
    if (signal) links.set(signal.id, signal);
  }
  return (
    <div className="space-y-2">
      {reasons.map((reason) => (
        <p key={reason}>
          <Reason text={reason} />
        </p>
      ))}
      {[...links.values()].map((signal) => (
        <TodayLink key={signal.id} signal={signal} onOpen={() => {}} />
      ))}
      <details>
        <summary className="min-h-11 cursor-pointer py-3 font-medium lg:min-h-0 lg:py-0">
          Ver o que cada resposta faz
        </summary>
        <div className="pt-2">{list}</div>
      </details>
    </div>
  );
}
