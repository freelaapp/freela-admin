"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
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
import { useReserveApprovals } from "@/modules/admin/application/use-reserve-approvals";
import {
  CompanyAuthorizationFields,
  MissingAuthorization,
  EMPTY_AUTHORIZATION,
  authorizationBodyOf,
  fieldErrorsOf,
  isAuthorizationReady,
  registeredLine,
  type AuthorizationDraft,
  type AuthorizationFieldKey,
  type CompanyAuthorizationBody,
} from "./company-authorization-fields";

/**
 * F2.1 do risco trabalhista (brecha F2-R7): o suporte escolhe suplentes no lugar da empresa ou
 * chama um suplente que ele mesmo pôs na lista só registrando quem da empresa autorizou, com os
 * mesmos campos do "Aprovar em nome da empresa" (P5, sem "Ninguém atendeu"). Abre quando a API
 * responde 422 `SUPPORT_AUTHORIZATION_REQUIRED` (a chave da F2 está ligada); `onConfirm` reenvia o
 * mesmo pedido com `authorization`. Os erros 422 com `fields` aparecem junto do campo; o que foi
 * digitado continua.
 */
export function SupportAuthorizationDialog({
  vacancyId,
  title,
  facts,
  done,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  vacancyId: string;
  /** Ex.: "Chamar Bia em nome da empresa?" */
  title: string;
  /** O que acontece ao confirmar (lista "Ao confirmar:"); a linha do registro vem depois. */
  facts: string[];
  /** Para "Fica registrado: {done} por você em nome de …" ("escolhido", "chamado"). */
  done: string;
  confirmLabel: string;
  /** Reenvia o pedido com a autorização. Rejeitar mantém o diálogo aberto com o erro. */
  onConfirm: (authorization: CompanyAuthorizationBody) => Promise<void>;
  onClose: () => void;
}) {
  const view = useReserveApprovals(vacancyId);
  const [draft, setDraft] = useState<AuthorizationDraft>(EMPTY_AUTHORIZATION);
  const [errors, setErrors] = useState<Partial<Record<AuthorizationFieldKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const authorizers = view.data?.authorizers ?? [];
  const now = new Date();
  const canSubmit = isAuthorizationReady(draft) && !pending;

  async function submit() {
    if (!canSubmit) return;
    setErrors({});
    setFormError(null);
    setPending(true);
    try {
      await onConfirm(authorizationBodyOf(draft, now));
      onClose();
    } catch (err) {
      const e = apiErrorOf(err);
      if (e.status === 422 || e.status === 400) {
        const all = fieldErrorsOf(e.extra.fields);
        const byField: Partial<Record<AuthorizationFieldKey, string>> = {
          authorizer: all.authorizer,
          channel: all.channel,
          authorizedAt: all.authorizedAt,
          note: all.note,
        };
        if (Object.values(byField).some(Boolean)) {
          setErrors(byField);
          return;
        }
      }
      setFormError(
        e.message ?? "Não foi possível concluir. O que você digitou continua aqui. Tente de novo.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !pending && !open && onClose()}>
      <DialogContent role="dialog" aria-label="Quem da empresa autorizou" className={DIALOG_FIT}>
        <DialogClose onClick={onClose} />
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <div
          data-testid="support-authorization-body"
          className={`space-y-4 ${DIALOG_BODY}`}
        >
          <p className="text-xs text-[#737373]">
            Com a regra nova, o suporte só escolhe ou chama suplente no lugar da empresa
            registrando quem dela autorizou.
          </p>
          {view.isLoading && (
            <Loader2 className="h-4 w-4 animate-spin text-neutral-400" aria-label="Carregando" />
          )}
          {view.isError && (
            <p role="alert" className="text-xs text-red-600">
              Não foi possível carregar as pessoas da empresa. Use &quot;Outra pessoa&quot; e
              digite o nome.
            </p>
          )}

          <CompanyAuthorizationFields
            idPrefix="support-authorization"
            authorizers={authorizers}
            draft={draft}
            onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
            errors={errors}
            onClearError={(key) => setErrors((s) => ({ ...s, [key]: undefined }))}
          />

          <div className="rounded-md bg-[#f7f7f7] p-3 text-xs text-[#1d1d1b]">
            <p className="font-semibold">Ao confirmar:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {facts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
              <li>{registeredLine(draft, authorizers, now, done)}</li>
            </ul>
          </div>

          <p className="text-xs text-[#737373]">
            Só confirme se alguém da empresa autorizou. Ninguém atendeu? Tente de novo mais tarde.
            O sistema não escolhe ninguém sozinho.
          </p>
        </div>

        {formError && (
          <p role="alert" className="mt-3 text-xs text-red-600">
            {formError}
          </p>
        )}

        <MissingAuthorization id="support-authorization-missing" draft={draft} />
        <DialogFooter className="mt-4">
          <Button
            variant="outline"
            className="min-h-11 lg:min-h-0"
            onClick={onClose}
            disabled={pending}
          >
            Voltar
          </Button>
          <Button
            variant="secondary"
            className="min-h-11 lg:min-h-0"
            onClick={submit}
            disabled={!canSubmit}
            aria-describedby="support-authorization-missing"
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
