"use client";

import { useRef, useState } from "react";
import { Loader2, Minus, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SUPER_ADMIN_RELEASE_HINT } from "@/app/(auth)/configuracoes/_components/super-admin-hint";
import { useAuth } from "@/modules/auth/application/use-auth";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type { RotationRelease, RotationSummary } from "@/modules/admin/infrastructure/rotation-api";
import {
  useCreateRotationRelease,
  useRevokeRotationRelease,
} from "@/modules/admin/application/use-rotation";
import {
  RELEASE_MAX_EXTRA,
  RELEASE_REASON_MAX,
  brasiliaToday,
  formatDayMonth,
  releaseEffectLine,
  releaseMaxDay,
  releaseServerErrors,
  validateReleaseInput,
} from "@/modules/admin/application/rotation-presentation";

const TEXTAREA_CLASS =
  "mt-1 flex w-full rounded-md border border-[#e5e5e5] bg-white px-3 py-2 text-sm text-[#1d1d1b] shadow-sm placeholder:text-[#a3a3a3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eca826] disabled:cursor-not-allowed disabled:opacity-50";

export interface ReleaseTarget {
  providerGlobalId: string;
  contractorId: string;
  providerName: string;
  /** "Bar do Zé". */
  employerLabel: string;
  /** As lojas que a liberação cobre ("Vale para todas as lojas Bar do Zé (Pinheiros, Moema)"). */
  storeNames?: string[];
  /** "Hoje: 6 de 6 em 30 dias (no limite)". */
  todayLine?: string | null;
}

/**
 * "Liberar com motivo" (`ux-f3-f4` §3.3): turnos a mais (1 a 3) até uma data (hoje a hoje + 30),
 * com motivo. Só super-admin. A liberação vale para a empresa inteira (todas as lojas que somam).
 * Aberto pela página do rodízio e pelo "Colocar na vaga" recusado (aí vem preenchido e o botão vira
 * "Liberar e colocar": depois de criar, chama `onReleased`, que refaz o aceite). Se a liberação
 * foi criada e o aceite falhou, diz isso na tela e o botão passa a só repetir o aceite.
 */
export function ReleaseDialog({
  target,
  summary,
  initialValidUntil,
  placeLabel,
  onReleased,
  onClose,
}: {
  target: ReleaseTarget;
  summary?: RotationSummary | null;
  initialValidUntil?: string;
  /** "Colocar na vaga": o botão vira "Liberar e colocar {nome}". */
  placeLabel?: string;
  /** Depois de criar. Se lançar, o diálogo avisa que a liberação ficou criada. */
  onReleased?: (release: RotationRelease) => Promise<void> | void;
  onClose: () => void;
}) {
  const { isSuperAdmin } = useAuth();
  const create = useCreateRotationRelease();
  const today = brasiliaToday();
  const [extra, setExtra] = useState(1);
  const [validUntil, setValidUntil] = useState(initialValidUntil ?? today);
  const [reason, setReason] = useState("");
  const [serverErrors, setServerErrors] = useState<{ extraShifts?: string; validUntil?: string; reason?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<RotationRelease | null>(null);
  const [placing, setPlacing] = useState(false);
  const inFlight = useRef(false);

  const first = target.providerName.split(" ")[0] ?? target.providerName;
  const local = validateReleaseInput({ extraShifts: extra, validUntil, reason }, today);
  const valid = !local.extraShifts && !local.validUntil && !local.reason;
  const reasonError = serverErrors.reason ?? (reason.trim() ? local.reason : undefined);
  const dateError = serverErrors.validUntil ?? local.validUntil;
  const busy = create.isPending || placing;
  const effect = releaseEffectLine(summary, extra, validUntil);

  const place = async (release: RotationRelease) => {
    if (!onReleased) return onClose();
    setPlacing(true);
    try {
      await onReleased(release);
      onClose();
    } catch (error) {
      const e = apiErrorOf(error);
      setFormError(
        `A liberação foi criada, mas não foi possível colocar ${first} na vaga${e.message ? `: ${e.message}` : "."} Use Colocar na vaga de novo.`,
      );
    } finally {
      setPlacing(false);
    }
  };

  const submit = async () => {
    if (busy || inFlight.current) return;
    if (created) return void place(created);
    if (!valid || !isSuperAdmin) return;
    inFlight.current = true;
    setFormError(null);
    setServerErrors({});
    try {
      const release = await create.mutateAsync({
        providerGlobalId: target.providerGlobalId,
        contractorId: target.contractorId,
        extraShifts: extra,
        validUntil,
        reason: reason.trim(),
      });
      setCreated(release);
      toast.success(
        `${first} liberada em ${target.employerLabel}: mais ${extra} ${extra === 1 ? "turno" : "turnos"} até ${formatDayMonth(validUntil)}.`,
      );
      await place(release);
    } catch (error) {
      const e = apiErrorOf(error);
      if (e.status === 409 && e.code === "ROTATION_RELEASE_EXISTS") {
        const d = (e.extra.details ?? {}) as { extraShifts?: number; validUntil?: string; createdByName?: string };
        setFormError(
          `${d.createdByName ?? "Alguém"} liberou agora há pouco (mais ${d.extraShifts ?? 1} ${(d.extraShifts ?? 1) === 1 ? "turno" : "turnos"} até ${formatDayMonth(d.validUntil)}). Confira.`,
        );
      } else if (e.status === 422 || e.status === 400) {
        const fields = releaseServerErrors(error);
        if (fields.extraShifts || fields.validUntil || fields.reason) setServerErrors(fields);
        else setFormError(e.message ?? "Não foi possível liberar. O que você digitou continua aqui.");
      } else if (e.status === 403) {
        setFormError(SUPER_ADMIN_RELEASE_HINT);
      } else {
        setFormError("Não foi possível liberar. O que você digitou continua aqui. Tente de novo.");
      }
    } finally {
      inFlight.current = false;
    }
  };

  const primary = placeLabel ? `Liberar e colocar ${first}` : `Liberar ${first}`;

  return (
    <Dialog open onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent role="dialog" aria-modal="true" aria-labelledby="release-dialog-title">
        <DialogHeader>
          <DialogTitle>
            <span id="release-dialog-title">
              Liberar {first} em {target.employerLabel}?
            </span>
          </DialogTitle>
          {target.todayLine && <DialogDescription>{target.todayLine}</DialogDescription>}
        </DialogHeader>
        <div data-testid="release-dialog-body" className="max-h-[55vh] space-y-4 overflow-y-auto pr-1 text-sm text-[#1d1d1b]">
          {!isSuperAdmin ? (
            <p role="note" className="text-xs text-[#737373]">
              {SUPER_ADMIN_RELEASE_HINT}
            </p>
          ) : (
            <>
              <div className="space-y-1">
                <Label htmlFor="release-extra">Turnos a mais</Label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 min-w-11 sm:min-h-0 sm:min-w-0"
                    aria-label="Diminuir turnos a mais"
                    disabled={extra <= 1 || busy || !!created}
                    onClick={() => setExtra((n) => Math.max(1, n - 1))}
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                  <span id="release-extra" role="status" className="w-6 text-center text-base font-semibold">
                    {extra}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 min-w-11 sm:min-h-0 sm:min-w-0"
                    aria-label="Aumentar turnos a mais"
                    disabled={extra >= RELEASE_MAX_EXTRA || busy || !!created}
                    onClick={() => setExtra((n) => Math.min(RELEASE_MAX_EXTRA, n + 1))}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                {serverErrors.extraShifts && <p className="text-xs text-red-600">{serverErrors.extraShifts}</p>}
              </div>

              <div className="space-y-1">
                <Label htmlFor="release-until">Vale até</Label>
                <Input
                  id="release-until"
                  type="date"
                  min={today}
                  max={releaseMaxDay(today)}
                  value={validUntil}
                  disabled={busy || !!created}
                  aria-invalid={!!dateError}
                  aria-describedby="release-until-hint"
                  onChange={(e) => {
                    setValidUntil(e.target.value);
                    setServerErrors((s) => ({ ...s, validUntil: undefined }));
                  }}
                />
                <p id="release-until-hint" className="text-xs text-red-600">
                  {dateError}
                </p>
              </div>

              <div className="space-y-1">
                <Label htmlFor="release-reason">Motivo (obrigatório)</Label>
                <textarea
                  id="release-reason"
                  rows={3}
                  maxLength={RELEASE_REASON_MAX}
                  value={reason}
                  disabled={busy || !!created}
                  aria-invalid={!!reasonError}
                  aria-describedby="release-reason-hint"
                  onChange={(e) => {
                    setReason(e.target.value);
                    setServerErrors((s) => ({ ...s, reason: undefined }));
                  }}
                  className={TEXTAREA_CLASS}
                />
                <p id="release-reason-hint" className="text-xs text-red-600">
                  {reasonError}
                </p>
              </div>

              <p className="text-xs text-[#737373]">
                Liberação é exceção. O limite protege a empresa e o Freela de vínculo de emprego.
              </p>
              <div className="text-xs">
                <p className="mb-1 font-medium text-[#1d1d1b]">Ao liberar:</p>
                <ul className="list-disc space-y-1 pl-5 text-[#737373]">
                  <li>
                    {first} pode entrar em mais {extra} {extra === 1 ? "turno" : "turnos"} com {target.employerLabel} até{" "}
                    {formatDayMonth(validUntil)}.
                  </li>
                  {target.storeNames && target.storeNames.length > 1 && (
                    <li>
                      Vale para todas as lojas {target.employerLabel} ({target.storeNames.join(", ")}).
                    </li>
                  )}
                  {effect && <li>{effect}</li>}
                  <li>Fica registrado: liberado por você, com o motivo.</li>
                </ul>
              </div>
            </>
          )}
        </div>
        {formError && (
          <p role="alert" className="mt-3 text-xs text-red-600">
            {formError}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Voltar
          </Button>
          {isSuperAdmin && (
            <Button onClick={() => void submit()} disabled={busy || (!created && !valid)}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {created ? `Tentar colocar ${first} de novo` : primary}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Desfazer liberação": pede o motivo (10 letras ou mais). */
export function RevokeReleaseDialog({
  release,
  providerName,
  onClose,
}: {
  release: { id: string; validUntil: string };
  providerName: string;
  onClose: () => void;
}) {
  const { isSuperAdmin } = useAuth();
  const revoke = useRevokeRotationRelease();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const local = validateReleaseInput({ extraShifts: 1, validUntil: brasiliaToday(), reason });
  const valid = !local.reason;

  const submit = async () => {
    if (!valid || revoke.isPending) return;
    setError(null);
    try {
      await revoke.mutateAsync({ id: release.id, reason: reason.trim() });
      toast.success("Liberação desfeita. Turnos já confirmados não mudam.");
      onClose();
    } catch (err) {
      const e = apiErrorOf(err);
      if (e.status === 409) setError("Esta liberação já tinha sido desfeita. Atualizamos a tela.");
      else if (e.status === 403) setError(SUPER_ADMIN_RELEASE_HINT);
      else setError(e.message ?? "Não foi possível desfazer. O que você digitou continua aqui.");
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !revoke.isPending && !open && onClose()}>
      <DialogContent role="dialog" aria-modal="true" aria-labelledby="revoke-release-title">
        <DialogHeader>
          <DialogTitle>
            <span id="revoke-release-title">Desfazer a liberação de {providerName}?</span>
          </DialogTitle>
          <DialogDescription>Valia até {formatDayMonth(release.validUntil)}.</DialogDescription>
        </DialogHeader>
        <div data-testid="revoke-dialog-body" className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
          {!isSuperAdmin ? (
            <p className="text-xs text-[#737373]">{SUPER_ADMIN_RELEASE_HINT}</p>
          ) : (
            <>
              <Label htmlFor="revoke-reason">Motivo (obrigatório)</Label>
              <textarea
                id="revoke-reason"
                rows={3}
                maxLength={RELEASE_REASON_MAX}
                value={reason}
                aria-describedby="revoke-reason-hint"
                onChange={(e) => setReason(e.target.value)}
                className={TEXTAREA_CLASS}
              />
              <p id="revoke-reason-hint" className="text-xs text-red-600">
                {reason.trim() ? local.reason : null}
              </p>
            </>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-xs text-red-600">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={revoke.isPending}>
            Voltar
          </Button>
          {isSuperAdmin && (
            <Button onClick={() => void submit()} disabled={!valid || revoke.isPending}>
              {revoke.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Desfazer liberação
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
