"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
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
import { apiErrorOf, type ApiError } from "@/modules/admin/infrastructure/api-error";
import {
  RELEASE_REASON_MAX,
  RELEASE_REASON_MIN,
  reasonLength,
} from "@/modules/admin/application/rotation-presentation";

const TEXTAREA_CLASS =
  "mt-1 flex w-full rounded-md border border-[#e5e5e5] bg-white px-3 py-2 text-sm text-[#1d1d1b] shadow-sm placeholder:text-[#a3a3a3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eca826] disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Diálogo de um motivo só (10 a 500 letras): "Marcar como conta separada" e "Desfazer marca".
 * Só super-admin escreve (a API também recusa com 403). O texto dos erros 409/422 vem da API.
 */
export function ReasonDialog({
  title,
  description,
  notice,
  confirmLabel,
  isSuperAdmin,
  submit,
  onClose,
  errorMessageFor,
}: {
  title: string;
  description?: string;
  /** Aviso fixo antes de confirmar (ex.: as liberações ativas da rede). */
  notice?: string | null;
  confirmLabel: string;
  isSuperAdmin: boolean;
  submit: (reason: string) => Promise<void>;
  onClose: () => void;
  /** Texto próprio para um erro da API (ex.: 409); `null`/ausente cai no padrão. */
  errorMessageFor?: (error: ApiError) => string | null;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const length = reasonLength(reason);
  const valid = length >= RELEASE_REASON_MIN && length <= RELEASE_REASON_MAX;

  const handle = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await submit(reason.trim());
      onClose();
    } catch (err) {
      const e = apiErrorOf(err);
      const own = errorMessageFor?.(e) ?? null;
      if (own) setError(own);
      else if (e.status === 403) setError(SUPER_ADMIN_RELEASE_HINT);
      else setError(e.message ?? "Não foi possível salvar. O que você digitou continua aqui. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent role="dialog" aria-modal="true" aria-labelledby="reason-dialog-title">
        <DialogHeader>
          <DialogTitle>
            <span id="reason-dialog-title">{title}</span>
          </DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div data-testid="reason-dialog-body" className="max-h-[55vh] space-y-3 overflow-y-auto pr-1 text-sm">
          {notice && (
            <p role="note" className="rounded-md bg-[#fff7e6] px-3 py-2 text-xs text-[#8a5a00]">
              {notice}
            </p>
          )}
          {!isSuperAdmin ? (
            <p className="text-xs text-[#737373]">{SUPER_ADMIN_RELEASE_HINT}</p>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="reason-dialog-text">Motivo (obrigatório)</Label>
              <textarea
                id="reason-dialog-text"
                rows={3}
                maxLength={RELEASE_REASON_MAX}
                value={reason}
                disabled={busy}
                aria-describedby="reason-dialog-hint"
                onChange={(e) => setReason(e.target.value)}
                className={TEXTAREA_CLASS}
              />
              <p id="reason-dialog-hint" className="text-xs text-red-600">
                {reason.trim() && !valid ? "Conte o motivo em pelo menos 10 letras." : null}
              </p>
            </div>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-xs text-red-600">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Voltar
          </Button>
          {isSuperAdmin && (
            <Button onClick={() => void handle()} disabled={!valid || busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {confirmLabel}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
