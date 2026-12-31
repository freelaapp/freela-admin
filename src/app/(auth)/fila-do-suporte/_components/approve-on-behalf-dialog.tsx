"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DIALOG_BODY,
  DIALOG_FIT,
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
import { hourLabel } from "@/modules/admin/application/support-queue-presentation";
import type { ReserveApprovalOption } from "@/modules/admin/infrastructure/reserve-approvals-api";
import {
  CompanyAuthorizationFields,
  MissingAuthorization,
  EMPTY_AUTHORIZATION,
  authorizationBodyOf,
  authorizerNameOf,
  fieldErrorsOf,
  firstName,
  isAuthorizationReady,
  registeredLine,
  type AuthorizationDraft,
  type AuthorizationFieldKey,
} from "./company-authorization-fields";

const OFFER_MINUTES = 15;

type FieldKey = AuthorizationFieldKey | "option";

const ptNumber = (n: number) => String(n).replace(".", ",");

function optionLine(o: ReserveApprovalOption): string {
  const parts = [o.name];
  if (typeof o.averageRating === "number" && o.averageRating > 0)
    parts.push(`★${ptNumber(o.averageRating)}`);
  if (typeof o.distanceInKm === "number") parts.push(`${ptNumber(o.distanceInKm)} km`);
  return parts.join(" · ");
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
  tzShiftMinutes,
  onClose,
}: {
  vacancyId: string;
  /** Fuso da vaga do cartão (a Fila fica fora do contexto da vaga). */
  tzShiftMinutes?: number;
  /** O pedido do cartão; ausente, vale o primeiro pedido vivo da vaga. */
  requestId?: string | null;
  onClose: () => void;
}) {
  const view = useReserveApprovals(vacancyId);
  const approve = useApproveReserveRequest(vacancyId);
  const [draft, setDraft] = useState<AuthorizationDraft>(EMPTY_AUTHORIZATION);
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
  const authorizerName = authorizerNameOf(draft, authorizers);

  const now = new Date();
  const canSubmit = live && isAuthorizationReady(draft) && !approve.isPending && !conflict;
  const registered = registeredLine(draft, authorizers, now, "aprovado");

  async function submit() {
    if (!request || !canSubmit || !draft.channel) return;
    setErrors({});
    setFormError(null);
    try {
      const result = await approve.mutateAsync({
        requestId: request.requestId,
        body: {
          version: request.version,
          candidacyId: chosenId && chosenId !== request.suggested.candidacyId ? chosenId : null,
          ...authorizationBodyOf(draft, now),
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

  return (
    <Dialog open onOpenChange={(open) => !approve.isPending && !open && onClose()}>
      <DialogContent role="dialog" aria-label="Aprovar em nome da empresa" className={DIALOG_FIT}>
        <DialogClose onClick={onClose} />
        <DialogHeader>
          <DialogTitle>
            {live ? `Aprovar ${personFirst} em nome da empresa?` : "Aprovar em nome da empresa"}
          </DialogTitle>
        </DialogHeader>

        <div data-testid="approve-dialog-body" className={`space-y-4 ${DIALOG_BODY}`}>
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

              <CompanyAuthorizationFields
                authorizers={authorizers}
                draft={draft}
                onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
                errors={errors}
                onClearError={(key) => setErrors((s) => ({ ...s, [key]: undefined }))}
                tzShiftMinutes={tzShiftMinutes}
              />

              {/* No corpo, e não no rodapé: três botões empilhados cobriam os campos com o teclado aberto. */}
              <Button
                variant="outline"
                className="min-h-11 lg:min-h-0"
                aria-expanded={picking}
                onClick={() => setPicking((v) => !v)}
                disabled={approve.isPending}
              >
                Escolher outra opção
              </Button>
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
                        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm ${selected ? "border-amber-300 bg-amber-50" : "border-[#e5e5e5] bg-white"}`}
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

        {live && !conflict && <MissingAuthorization id="approve-missing" draft={draft} />}
        <DialogFooter className="mt-4">
          <Button variant="outline" className="min-h-11 lg:min-h-0" onClick={onClose} disabled={approve.isPending}>
            Voltar
          </Button>
          {live && (
            <Button
              variant="secondary"
              className="min-h-11 lg:min-h-0"
              onClick={submit}
              disabled={!canSubmit}
              aria-describedby="approve-missing"
            >
              {approve.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {`Aprovar ${personFirst}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
