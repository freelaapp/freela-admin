"use client";

import { useVacancyShift } from "@/lib/vacancy-clock-context";
import { ChoicePills } from "@/components/ui/choice-pills";
import { Input } from "@/components/ui/input";
import {
  CONTACT_CHANNEL_OPTIONS,
  hourLabel,
} from "@/modules/admin/application/support-queue-presentation";
import type {
  ApproveOnBehalfBody,
  ReserveApprovalAuthorizer,
  ReserveApprovalChannel,
} from "@/modules/admin/infrastructure/reserve-approvals-api";

/**
 * Quem da empresa autorizou o suporte (decisão P5 da F2): os 4 campos do "Aprovar em nome da
 * empresa" (quem, como, horário da conversa e o que a pessoa disse), num lugar só. Usados pelo
 * `ApproveOnBehalfDialog` (F2) e pelo `SupportAuthorizationDialog` (F2.1: "Escolher suplentes no
 * lugar da empresa" e "Chamar suplente"). Sem a opção "Ninguém atendeu" (P5).
 */

export const OTHER_AUTHORIZER = "__other__";
const SP_TZ = "America/Sao_Paulo";
/** 44 px no toque. As pílulas são de outras telas também: o tamanho muda só aqui. */
const PILLS = "[&_button]:min-h-11 lg:[&_button]:min-h-0";

export type AuthorizationFieldKey = "authorizer" | "channel" | "authorizedAt" | "note";

export interface AuthorizationDraft {
  /** `userId` de um dos `authorizers`, ou `OTHER_AUTHORIZER` ("Outra pessoa"). */
  authorizer: string;
  otherName: string;
  channel: ReserveApprovalChannel | "";
  /** "14:35" (hoje, em Brasília); vazio = agora. */
  time: string;
  note: string;
}

export const EMPTY_AUTHORIZATION: AuthorizationDraft = {
  authorizer: "",
  otherName: "",
  channel: "",
  time: "",
  note: "",
};

/** O que a API recebe: os mesmos campos e nomes do corpo do "Aprovar em nome". */
export type CompanyAuthorizationBody = Omit<ApproveOnBehalfBody, "version" | "candidacyId">;

export const firstName = (name: string | null | undefined) =>
  (name ?? "").trim().split(/\s+/)[0] || "";

/** "14:35" de hoje, em Brasília, como instante ISO. Vazio ou inválido: `null` (a API usa agora). */
export function conversationInstant(time: string, now: Date): string | null {
  if (!/^\d{2}:\d{2}$/.test(time)) return null;
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: SP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const at = new Date(`${day}T${time}:00-03:00`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

/** Os erros 422 que a API devolve em `fields`, para o campo certo do diálogo. */
export function fieldErrorsOf(
  fields: unknown,
): Partial<Record<AuthorizationFieldKey | "option", string>> {
  if (!fields || typeof fields !== "object") return {};
  const f = fields as Record<string, unknown>;
  const text = (k: string) => (typeof f[k] === "string" && f[k] ? (f[k] as string) : undefined);
  return {
    authorizer: text("authorizedBy") ?? text("authorizedByUserId") ?? text("authorizedByName"),
    channel: text("channel"),
    authorizedAt: text("authorizedAt"),
    note: text("note"),
    option: text("candidacyId"),
  };
}

/** O nome de quem autorizou (da lista da empresa, ou o digitado em "Outra pessoa"). */
export function authorizerNameOf(
  draft: AuthorizationDraft,
  authorizers: ReserveApprovalAuthorizer[],
): string {
  return draft.authorizer === OTHER_AUTHORIZER
    ? draft.otherName.trim()
    : (authorizers.find((a) => a.userId === draft.authorizer)?.name ?? "");
}

/** O que ainda falta preencher, em palavras: quem, como e o que a pessoa disse, com 5 letras. */
export function missingAuthorization(draft: AuthorizationDraft): string[] {
  const authorizer =
    draft.authorizer === OTHER_AUTHORIZER
      ? draft.otherName.trim().length < 2 && "o nome de quem autorizou"
      : !draft.authorizer && "quem autorizou";
  return [
    authorizer,
    !draft.channel && "como",
    draft.note.trim().length < 5 && "o que a pessoa disse",
  ].filter((part): part is string => !!part);
}

export const isAuthorizationReady = (draft: AuthorizationDraft) =>
  missingAuthorization(draft).length === 0;

/** O botão de confirmar fica desligado: este texto diz por quê. */
export function MissingAuthorization({ id, draft }: { id: string; draft: AuthorizationDraft }) {
  const missing = missingAuthorization(draft);
  if (missing.length === 0) return null;
  return (
    <p id={id} className="mt-3 text-sm text-[#1d1d1b]">
      {`Falta dizer: ${missing.join(", ")}.`}
    </p>
  );
}

/** O corpo da API a partir do que foi digitado (só chame com `isAuthorizationReady`). */
export function authorizationBodyOf(draft: AuthorizationDraft, now: Date): CompanyAuthorizationBody {
  return {
    authorizedByUserId: draft.authorizer === OTHER_AUTHORIZER ? null : draft.authorizer,
    authorizedByName: draft.authorizer === OTHER_AUTHORIZER ? draft.otherName.trim() : null,
    channel: draft.channel as ReserveApprovalChannel,
    authorizedAt: conversationInstant(draft.time, now),
    note: draft.note.trim(),
  };
}

/**
 * "Fica registrado: {aprovado} por você em nome de {Carla}, por {ligação} {14h35}." — `done` é o
 * que o suporte fez ("aprovado", "escolhido", "chamado").
 */
export function registeredLine(
  draft: AuthorizationDraft,
  authorizers: ReserveApprovalAuthorizer[],
  now: Date,
  done: string,
): string {
  const authorizerName = authorizerNameOf(draft, authorizers);
  const channelWord = draft.channel === "WHATSAPP" ? "WhatsApp" : "ligação";
  const talkedAt = draft.time
    ? draft.time.replace(/^0/, "").replace(":", "h").replace(/h00$/, "h")
    : hourLabel(now);
  return authorizerName && draft.channel
    ? `Fica registrado: ${done} por você em nome de ${firstName(authorizerName)}, por ${channelWord} ${talkedAt}.`
    : `Fica registrado: ${done} por você em nome de quem autorizou.`;
}

/**
 * Os 4 campos. Controlado: o diálogo guarda o rascunho (`draft`) e os erros. Quem, horário e o que
 * a pessoa disse limpam o próprio erro ao mudar (como no diálogo da F2).
 */
export function CompanyAuthorizationFields({
  authorizers,
  draft,
  onChange,
  errors,
  onClearError,
  idPrefix = "approve",
  tzShiftMinutes,
}: {
  authorizers: ReserveApprovalAuthorizer[];
  draft: AuthorizationDraft;
  onChange: (patch: Partial<AuthorizationDraft>) => void;
  errors: Partial<Record<AuthorizationFieldKey, string>>;
  onClearError: (key: AuthorizationFieldKey) => void;
  /** Prefixo dos `id` do horário e da nota (`approve-time`, `approve-note`). */
  idPrefix?: string;
  /** Fuso da vaga (a Fila manda; dentro da vaga vem do contexto). Diferente de 0, o horário avisa que é o de Brasília. */
  tzShiftMinutes?: number;
}) {
  const shiftDoContexto = useVacancyShift();
  const foraDeBrasilia = (tzShiftMinutes ?? shiftDoContexto) !== 0;
  const authorizerOptions = [
    ...authorizers.map((a) => ({ value: a.userId, label: a.name })),
    { value: OTHER_AUTHORIZER, label: "Outra pessoa" },
  ];
  const timeId = `${idPrefix}-time`;
  const noteId = `${idPrefix}-note`;

  return (
    <>
      <div>
        <p className="mb-1.5 text-xs font-semibold text-[#1d1d1b]">Quem da empresa autorizou? *</p>
        <ChoicePills
          aria-label="Quem da empresa autorizou?"
          className={PILLS}
          options={authorizerOptions}
          value={draft.authorizer}
          onChange={(v) => {
            onChange({ authorizer: v });
            onClearError("authorizer");
          }}
        />
        {draft.authorizer === OTHER_AUTHORIZER && (
          <Input
            className="mt-2 min-h-11 lg:min-h-0"
            aria-label="Nome de quem autorizou"
            placeholder="Nome de quem autorizou"
            maxLength={120}
            value={draft.otherName}
            onChange={(e) => onChange({ otherName: e.target.value })}
          />
        )}
        {errors.authorizer && <p className="mt-1 text-xs text-red-600">{errors.authorizer}</p>}
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold text-[#1d1d1b]">Como? *</p>
        <ChoicePills
          aria-label="Como?"
          className={PILLS}
          options={CONTACT_CHANNEL_OPTIONS}
          value={draft.channel as ReserveApprovalChannel}
          onChange={(v) => onChange({ channel: v })}
        />
        {errors.channel && <p className="mt-1 text-xs text-red-600">{errors.channel}</p>}
      </div>

      <div>
        <label htmlFor={timeId} className="mb-1.5 block text-xs font-semibold text-[#1d1d1b]">
          Horário da conversa
        </label>
        <Input
          id={timeId}
          type="time"
          className="min-h-11 w-32 lg:min-h-0"
          value={draft.time}
          onChange={(e) => {
            onChange({ time: e.target.value });
            onClearError("authorizedAt");
          }}
        />
        <p className="mt-1 text-xs text-[#737373]">
          Em branco vale agora.
          {foraDeBrasilia ? " Horário de Brasília, o de quem atende, não o da cidade da vaga." : ""}
        </p>
        {errors.authorizedAt && <p className="mt-1 text-xs text-red-600">{errors.authorizedAt}</p>}
      </div>

      <div>
        <label htmlFor={noteId} className="mb-1.5 block text-xs font-semibold text-[#1d1d1b]">
          O que a pessoa disse *
        </label>
        <textarea
          id={noteId}
          rows={3}
          maxLength={500}
          value={draft.note}
          onChange={(e) => {
            onChange({ note: e.target.value });
            onClearError("note");
          }}
          className="w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-base focus:outline-none lg:text-sm focus:ring-2 focus:ring-[#eca826]/30"
        />
        {errors.note && <p className="mt-1 text-xs text-red-600">{errors.note}</p>}
      </div>
    </>
  );
}
