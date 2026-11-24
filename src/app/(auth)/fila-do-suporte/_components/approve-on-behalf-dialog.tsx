"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChoicePills } from "@/components/ui/choice-pills";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  useApproveReserveRequest,
  useReserveApprovalOptions,
  useReserveApprovals,
} from "@/modules/admin/application/use-reserve-approvals";
import {
  CONTACT_CHANNEL_OPTIONS,
  hourLabel,
} from "@/modules/admin/application/support-queue-presentation";
import type {
  ReserveApprovalChannel,
  ReserveApprovalOption,
} from "@/modules/admin/infrastructure/reserve-approvals-api";

const OTHER = "__other__";
const OFFER_MINUTES = 15;
const SP_TZ = "America/Sao_Paulo";

type FieldKey = "authorizer" | "channel" | "authorizedAt" | "note" | "option";

const firstName = (name: string | null | undefined) =>
  (name ?? "").trim().split(/\s+/)[0] || "";

const ptNumber = (n: number) => String(n).replace(".", ",");

/** "14:35" de hoje, em Brasília, como instante ISO. Vazio ou inválido: `null` (a API usa agora). */
function conversationInstant(time: string, now: Date): string | null {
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

function optionLine(o: ReserveApprovalOption): string {
  const parts = [o.name];
  if (typeof o.averageRating === "number" && o.averageRating > 0)
    parts.push(`★${ptNumber(o.averageRating)}`);
  if (typeof o.distanceInKm === "number") parts.push(`${ptNumber(o.distanceInKm)} km`);
  return parts.join(" · ");
}

/** Os erros 422 que a API devolve em `fields`, para o campo certo do diálogo. */
function fieldErrorsOf(fields: unknown): Partial<Record<FieldKey, string>> {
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

/** 409: a empresa (ou outra pessoa do suporte) respondeu antes. */
function conflictMessage(details: unknown, suggestedFirstName: string): string {
  const d = (details && typeof details === "object" ? details : {}) as Record<string, unknown>;
  const who = firstName(typeof d.decidedByName === "string" ? d.decidedByName : null);
  const chosen = firstName(typeof d.chosenFirstName === "string" ? d.chosenFirstName : null);
  const at = typeof d.decidedAt === "string" ? hourLabel(new Date(d.decidedAt)) : null;
  const kind = d.decidedByKind === "ADMIN" ? "o suporte" : "a empresa";
  const when = at ? ` às ${at}` : "";
  if (d.status === "APPROVED" && who)
    return `${kind === "a empresa" ? "A empresa" : "O suporte"} respondeu agora há pouco: ${who} aprovou ${chosen || suggestedFirstName}${when}. Nada a fazer.`;
  if (d.status === "REJECTED" && who)
    return `A empresa respondeu agora há pouco: ${who} recusou ${suggestedFirstName}${when}. Nada a fazer.`;
  return "Este pedido mudou agora há pouco. Nada a fazer: feche e confira a vaga.";
}

/**
 * "Aprovar em nome da empresa" (F2 do risco trabalhista, E6; `ux.md` §6): o suporte só aprova o
 * suplente sugerido depois de falar com alguém da empresa e registra quem autorizou, como e o que
 * a pessoa disse. Sem a opção "Ninguém atendeu" (P5): sem ninguém da empresa, o caminho é
 * "Registrar contato" e tentar de novo. Os erros 422 aparecem junto do campo.
 */
export function ApproveOnBehalfDialog({
  vacancyId,
  requestId,
  onClose,
}: {
  vacancyId: string;
  /** O pedido do cartão; ausente, vale o primeiro pedido vivo da vaga. */
  requestId?: string | null;
  onClose: () => void;
}) {
  const view = useReserveApprovals(vacancyId);
  const approve = useApproveReserveRequest(vacancyId);
  const [authorizer, setAuthorizer] = useState<string>("");
  const [otherName, setOtherName] = useState("");
  const [channel, setChannel] = useState<ReserveApprovalChannel | "">("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);

  const requests = view.data?.requests ?? [];
  const request =
    requests.find((r) => r.requestId === requestId) ??
    requests.find((r) => r.status === "OPEN" || r.status === "EXPIRED");
  const live = !!request && (request.status === "OPEN" || request.status === "EXPIRED");
  const options = useReserveApprovalOptions(vacancyId, request?.requestId ?? null, picking);

  const authorizers = view.data?.authorizers ?? [];
  const chosenOption = options.data?.items.find((o) => o.candidacyId === chosenId);
  const personFirst =
    chosenId && chosenOption
      ? chosenOption.firstName || firstName(chosenOption.name)
      : (request?.suggested.firstName ?? "");
  const authorizerName =
    authorizer === OTHER
      ? otherName.trim()
      : (authorizers.find((a) => a.userId === authorizer)?.name ?? "");

  const now = new Date();
  const noteOk = note.trim().length >= 5;
  const authorizerOk = authorizer === OTHER ? otherName.trim().length >= 2 : !!authorizer;
  const canSubmit =
    live && authorizerOk && !!channel && noteOk && !approve.isPending && !conflict;

  const channelWord = channel === "WHATSAPP" ? "WhatsApp" : "ligação";
  const talkedAt = time ? time.replace(/^0/, "").replace(":", "h").replace(/h00$/, "h") : hourLabel(now);
  const registered =
    authorizerName && channel
      ? `Fica registrado: aprovado por você em nome de ${firstName(authorizerName)}, por ${channelWord} ${talkedAt}.`
      : "Fica registrado: aprovado por você em nome de quem autorizou.";

  async function submit() {
    if (!request || !canSubmit || !channel) return;
    setErrors({});
    setFormError(null);
    try {
      const result = await approve.mutateAsync({
        requestId: request.requestId,
        body: {
          version: request.version,
          candidacyId: chosenId && chosenId !== request.suggested.candidacyId ? chosenId : null,
          authorizedByUserId: authorizer === OTHER ? null : authorizer,
          authorizedByName: authorizer === OTHER ? otherName.trim() : null,
          channel,
          authorizedAt: conversationInstant(time, now),
          note: note.trim(),
        },
      });
      // O texto segue o que a API fez: convite só quando havia chamada esperando o OK; se o
      // aprovado ficou ocupado a API pediu o OK do próximo (`next`); sugestão avulsa só aprova.
      const aftermath = result?.next
        ? `${personFirst} não pôde receber o convite agora e o sistema pediu o OK do próximo.`
        : request.trigger === "SUGGESTION"
          ? `${personFirst} fica aprovado como suplente.`
          : `${personFirst} recebeu o convite.`;
      toast.success(`Aprovado em nome de ${authorizerName}. ${aftermath}`);
      onClose();
    } catch (err) {
      const e = apiErrorOf(err);
      if (e.status === 409) {
        setConflict(conflictMessage(e.extra.details, request.suggested.firstName));
        return;
      }
      if (e.status === 422 || e.status === 400) {
        const byField = fieldErrorsOf(e.extra.fields);
        if (Object.values(byField).some(Boolean)) {
          setErrors(byField);
          if (byField.option) {
            // A escolha ficou inválida: descarta, e abre a lista para ver as opções de agora.
            setChosenId(null);
            setPicking(true);
          }
          return;
        }
        if (e.message) {
          setFormError(e.message);
          return;
        }
      }
      if (e.status === 410 && e.message) {
        setFormError(e.message);
        return;
      }
      setFormError("Não foi possível aprovar. O que você digitou continua aqui. Tente de novo.");
    }
  }

  const authorizerOptions = [
    ...authorizers.map((a) => ({ value: a.userId, label: a.name })),
    { value: OTHER, label: "Outra pessoa" },
  ];

  return (
    <Dialog open onOpenChange={(open) => !approve.isPending && !open && onClose()}>
      <DialogContent role="dialog" aria-label="Aprovar em nome da empresa">
        <DialogClose onClick={onClose} />
        <DialogHeader>
          <DialogTitle>
            {live ? `Aprovar ${personFirst} em nome da empresa?` : "Aprovar em nome da empresa"}
          </DialogTitle>
        </DialogHeader>

        <div data-testid="approve-dialog-body" className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
          {view.isLoading && <Loader2 className="h-4 w-4 animate-spin text-neutral-400" aria-label="Carregando" />}
          {view.isError && (
            <p role="alert" className="text-xs text-red-600">
              Não foi possível carregar o pedido. Feche e tente de novo.
            </p>
          )}
          {view.data && !live && (
            <p className="text-sm text-[#737373]">
              Não há pedido de OK aberto para esta vaga: a empresa pode ter respondido ou o pedido
              foi cancelado. Feche e confira a vaga.
            </p>
          )}

          {live && request && (
            <>
              <p className="text-xs text-[#737373]">
                {request.title}. Sugerido: {request.suggested.name}.
              </p>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#1d1d1b]">Quem da empresa autorizou? *</p>
                <ChoicePills
                  aria-label="Quem da empresa autorizou?"
                  options={authorizerOptions}
                  value={authorizer}
                  onChange={(v) => {
                    setAuthorizer(v);
                    setErrors((s) => ({ ...s, authorizer: undefined }));
                  }}
                />
                {authorizer === OTHER && (
                  <Input
                    className="mt-2"
                    aria-label="Nome de quem autorizou"
                    placeholder="Nome de quem autorizou"
                    maxLength={120}
                    value={otherName}
                    onChange={(e) => setOtherName(e.target.value)}
                  />
                )}
                {errors.authorizer && <p className="mt-1 text-xs text-red-600">{errors.authorizer}</p>}
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#1d1d1b]">Como? *</p>
                <ChoicePills
                  aria-label="Como?"
                  options={CONTACT_CHANNEL_OPTIONS}
                  value={channel as ReserveApprovalChannel}
                  onChange={setChannel}
                />
                {errors.channel && <p className="mt-1 text-xs text-red-600">{errors.channel}</p>}
              </div>

              <div>
                <label htmlFor="approve-time" className="mb-1.5 block text-xs font-semibold text-[#1d1d1b]">
                  Horário da conversa
                </label>
                <Input
                  id="approve-time"
                  type="time"
                  className="w-32"
                  value={time}
                  onChange={(e) => {
                    setTime(e.target.value);
                    setErrors((s) => ({ ...s, authorizedAt: undefined }));
                  }}
                />
                <p className="mt-1 text-xs text-[#737373]">Em branco vale agora.</p>
                {errors.authorizedAt && <p className="mt-1 text-xs text-red-600">{errors.authorizedAt}</p>}
              </div>

              <div>
                <label htmlFor="approve-note" className="mb-1.5 block text-xs font-semibold text-[#1d1d1b]">
                  O que a pessoa disse *
                </label>
                <textarea
                  id="approve-note"
                  rows={3}
                  maxLength={500}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    setErrors((s) => ({ ...s, note: undefined }));
                  }}
                  className="w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
                />
                {errors.note && <p className="mt-1 text-xs text-red-600">{errors.note}</p>}
              </div>

              {picking && (
                <div role="radiogroup" aria-label="Outras opções" className="space-y-1.5">
                  {options.isLoading && <Loader2 className="h-4 w-4 animate-spin text-neutral-400" aria-label="Carregando opções" />}
                  {options.isError && (
                    <p className="text-xs text-red-600">Não foi possível carregar as opções.</p>
                  )}
                  {options.data && options.data.items.length === 0 && (
                    <p className="text-xs text-[#737373]">Não há outras opções agora.</p>
                  )}
                  {(options.data?.items ?? []).map((o) => {
                    const selected = (chosenId ?? request.suggested.candidacyId) === o.candidacyId;
                    return (
                      <button
                        key={o.candidacyId}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setChosenId(o.candidacyId)}
                        className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm ${selected ? "border-amber-300 bg-amber-50" : "border-[#e5e5e5] bg-white"}`}
                      >
                        <span className="min-w-0 truncate">{optionLine(o)}</span>
                        {o.suggested && <span className="shrink-0 text-[11px] text-[#737373]">Sugerido</span>}
                      </button>
                    );
                  })}
                  {errors.option && <p className="text-xs text-red-600">{errors.option}</p>}
                </div>
              )}

              <div className="rounded-md bg-[#f7f7f7] p-3 text-xs text-[#1d1d1b]">
                <p className="font-semibold">Ao aprovar:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  <li>
                    {request.trigger === "SUGGESTION"
                      ? `${personFirst} fica aprovado como suplente. Se alguém sair, a chamada sai na hora.`
                      : `${personFirst} recebe o convite agora e tem até ${hourLabel(new Date(now.getTime() + OFFER_MINUTES * 60_000))} para aceitar.`}
                  </li>
                  <li>{registered}</li>
                  <li>A empresa recebe um aviso.</li>
                </ul>
              </div>

              <p className="text-xs text-[#737373]">
                Só aprove se alguém da empresa autorizou. Ninguém atendeu? Use Registrar contato e tente de novo. O sistema não escolhe ninguém sozinho.
              </p>
            </>
          )}
        </div>

        {conflict && (
          <p role="alert" className="mt-3 text-sm font-medium text-[#1d1d1b]">
            {conflict}
          </p>
        )}
        {formError && (
          <p role="alert" className="mt-3 text-xs text-red-600">
            {formError}
          </p>
        )}

        <DialogFooter className="flex-col gap-2 sm:flex-row">
          {live && (
            <Button
              variant="outline"
              className="min-h-11 sm:min-h-0"
              onClick={() => setPicking((v) => !v)}
              disabled={approve.isPending}
            >
              Escolher outra opção
            </Button>
          )}
          <Button variant="outline" className="min-h-11 sm:min-h-0" onClick={onClose} disabled={approve.isPending}>
            Voltar
          </Button>
          {live && (
            <Button className="min-h-11 sm:min-h-0" onClick={submit} disabled={!canSubmit}>
              {approve.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {`Aprovar ${personFirst}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
