"use client";

import { useId, useState } from "react";
import { Loader2, Scale } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { SUPER_ADMIN_LEGAL_HOLD_HINT } from "@/app/(auth)/configuracoes/_components/super-admin-hint";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  LEGAL_HOLD_REASON_MIN,
  type LegalHold,
  type LegalHoldKind,
  type LegalHoldSubjectType,
} from "@/modules/admin/infrastructure/hiring-record-api";
import {
  useCloseLegalHold,
  useCreateLegalHold,
  useLegalHolds,
} from "@/modules/admin/application/use-hiring-record";
import { legalHoldBadge, legalHoldKindLabel } from "@/modules/admin/application/ficha-presentation";
import { reasonLength } from "@/modules/admin/application/records-export-presentation";
import { useAuth } from "@/modules/auth/application/use-auth";

export const LEGAL_HOLD_CHANGED_TEXT = "Alguém mudou esta retenção agora. Atualize a página.";

const KINDS: Array<{ value: LegalHoldKind; label: string }> = [
  { value: "LAWSUIT", label: "Ação trabalhista" },
  { value: "INSPECTION", label: "Fiscalização" },
  { value: "OTHER", label: "Outro" },
];

function errorText(err: unknown): string {
  const e = apiErrorOf(err);
  if (e.code === "LEGAL_HOLD_CHANGED_MEANWHILE" || e.code === "LEGAL_HOLD_ALREADY_CLOSED") {
    return LEGAL_HOLD_CHANGED_TEXT;
  }
  if (e.code === "SUPER_ADMIN_REQUIRED") return e.message ?? SUPER_ADMIN_LEGAL_HOLD_HINT;
  return e.message ?? "Não foi possível salvar. Tente de novo.";
}

interface CreateProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subjectType: LegalHoldSubjectType;
  subjectId: string;
}

/**
 * "Guardar até o fim de um processo" (risco trabalhista F4, 6.3; A6; `ux-f3-f4.md` §5.5). Só o
 * super-admin abre (a API responde 403 `SUPER_ADMIN_REQUIRED` para os outros).
 */
export function LegalHoldDialog({ open, onOpenChange, subjectType, subjectId }: CreateProps) {
  const ids = { kind: useId(), ref: useId(), reason: useId() };
  const [kind, setKind] = useState<LegalHoldKind>("LAWSUIT");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const create = useCreateLegalHold(subjectType, subjectId);
  const reasonOk = reasonLength(reason) >= LEGAL_HOLD_REASON_MIN;
  const refOk = reference.trim().length > 0;

  const submit = () => {
    setTouched(true);
    setError(null);
    if (!reasonOk || !refOk) return;
    create.mutate(
      { kind, reference, reason },
      {
        onSuccess: () => {
          toast.success("Retenção aberta.");
          onOpenChange(false);
        },
        onError: (err) => setError(errorText(err)),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !create.isPending && onOpenChange(o)}>
      <DialogContent role="dialog" aria-modal="true" aria-label="Guardar até o fim de um processo">
        <DialogClose onClick={() => !create.isPending && onOpenChange(false)} />
        <DialogHeader>
          <DialogTitle>Guardar até o fim de um processo</DialogTitle>
          <DialogDescription>
            Os registros deixam de ter data para sair enquanto a retenção estiver aberta. Fica registrado quem abriu e o
            motivo.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1 text-sm">
          <div className="space-y-1">
            <Label htmlFor={ids.kind}>Tipo</Label>
            <NativeSelect id={ids.kind} value={kind} onChange={(e) => setKind(e.target.value as LegalHoldKind)}>
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor={ids.ref}>Número ou referência</Label>
            <Input id={ids.ref} value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} />
            {touched && !refOk && <p className="text-xs text-red-600">Informe o número ou a referência.</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor={ids.reason}>Motivo</Label>
            <textarea
              id={ids.reason}
              rows={3}
              maxLength={2000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-[#e5e5e5] bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
            />
            <p className="text-xs text-[#737373]">10 letras ou mais.</p>
            {touched && !reasonOk && (
              <p className="text-xs text-red-600">Escreva o motivo com 10 letras ou mais.</p>
            )}
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" className="min-h-11" onClick={() => onOpenChange(false)} disabled={create.isPending}>
            Cancelar
          </Button>
          <Button className="min-h-11" onClick={submit} disabled={create.isPending}>
            {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface CloseProps {
  hold: LegalHold;
  subjectType: LegalHoldSubjectType;
  subjectId: string;
  onClose: () => void;
}

/** "Encerrar" a retenção, com motivo. O 409 diz que alguém mudou a retenção agora. */
export function CloseLegalHoldDialog({ hold, subjectType, subjectId, onClose }: CloseProps) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = useCloseLegalHold(subjectType, subjectId);
  const reasonOk = reasonLength(reason) >= LEGAL_HOLD_REASON_MIN;

  const submit = () => {
    setTouched(true);
    setError(null);
    if (!reasonOk) return;
    close.mutate(
      { id: hold.id, reason, expectedVersion: hold.version },
      {
        onSuccess: () => {
          toast.success("Retenção encerrada.");
          onClose();
        },
        onError: (err) => setError(errorText(err)),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !close.isPending && onClose()}>
      <DialogContent role="dialog" aria-modal="true" aria-label="Encerrar a retenção">
        <DialogClose onClick={() => !close.isPending && onClose()} />
        <DialogHeader>
          <DialogTitle>Encerrar a retenção</DialogTitle>
          <DialogDescription>{legalHoldBadge(hold)}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1 text-sm">
          <div className="space-y-1">
            <Label htmlFor={id}>Motivo do encerramento</Label>
            <textarea
              id={id}
              rows={3}
              maxLength={2000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-[#e5e5e5] bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
            />
            {touched && !reasonOk && (
              <p className="text-xs text-red-600">Escreva o motivo com 10 letras ou mais.</p>
            )}
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" className="min-h-11" onClick={onClose} disabled={close.isPending}>
            Voltar
          </Button>
          <Button className="min-h-11" onClick={submit} disabled={close.isPending}>
            {close.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Encerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface PanelProps {
  subjectType: LegalHoldSubjectType;
  subjectId: string;
  /** Holds já lidos (a ficha os traz no corpo); sem eles, o painel busca. */
  holds?: LegalHold[];
}

/**
 * O selo de cada retenção aberta ("Guardada por processo: …"), **Encerrar** e **Guardar até o fim de
 * um processo** (estes dois só para o super-admin; os outros veem a dica). Só aparece para quem tem
 * `RECORDS` (quem chama confere).
 */
export function LegalHoldsPanel({ subjectType, subjectId, holds: given }: PanelProps) {
  const { isSuperAdmin } = useAuth();
  const fetched = useLegalHolds(subjectType, subjectId, !given);
  const holds = given ?? fetched.data ?? null;
  const [creating, setCreating] = useState(false);
  const [closing, setClosing] = useState<LegalHold | null>(null);
  if (holds === null && !given) return null;
  const open = (holds ?? []).filter((h) => !h.closedAt);

  return (
    <div className="space-y-2" data-testid="legal-holds-panel">
      {open.map((h) => (
        <div
          key={h.id}
          className="flex flex-col gap-2 rounded-lg border border-[#c2410c]/30 bg-[#fff7ed] p-3 text-sm sm:flex-row sm:items-center"
        >
          <p className="flex-1 text-[#7c2d12]">
            <Scale className="mr-1 inline h-4 w-4" aria-hidden />
            {legalHoldBadge(h)}
            <span className="block text-xs text-[#9a3412]">
              {legalHoldKindLabel(h.kind)} · {h.reason}
            </span>
          </p>
          {isSuperAdmin && (
            <Button variant="outline" size="sm" onClick={() => setClosing(h)}>
              Encerrar
            </Button>
          )}
        </div>
      ))}
      {isSuperAdmin && (
        <Button variant="outline" className="min-h-11" onClick={() => setCreating(true)}>
          <Scale className="mr-2 h-4 w-4" aria-hidden />
          Guardar até o fim de um processo
        </Button>
      )}
      {creating && (
        <LegalHoldDialog open={creating} onOpenChange={setCreating} subjectType={subjectType} subjectId={subjectId} />
      )}
      {closing && (
        <CloseLegalHoldDialog
          hold={closing}
          subjectType={subjectType}
          subjectId={subjectId}
          onClose={() => setClosing(null)}
        />
      )}
    </div>
  );
}
