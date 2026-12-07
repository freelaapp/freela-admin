"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChoicePills } from "@/components/ui/choice-pills";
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
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  PARAMETER_REASON_MAX,
  type PlatformParameter,
} from "@/modules/admin/infrastructure/platform-parameters-api";
import {
  useParameterChanges,
  useUpdatePlatformParameter,
} from "@/modules/admin/application/use-platform-parameters";
import {
  changeLine,
  changeScopeNote,
  isFlagParameter,
  parameterValueLabel,
  rangeHint,
  saveButtonLabel,
  savedMessage,
  validateParameterInput,
} from "@/modules/admin/application/platform-parameters-presentation";
import { SUPER_ADMIN_ONLY_HINT } from "./super-admin-hint";

const TEXTAREA_CLASS =
  "mt-1 flex w-full rounded-md border border-[#e5e5e5] bg-white px-3 py-2 text-sm text-[#1d1d1b] shadow-sm placeholder:text-[#a3a3a3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eca826] disabled:cursor-not-allowed disabled:opacity-50";

function fieldMessage(error: ReturnType<typeof apiErrorOf>, field: "value" | "reason"): string | null {
  const fields = error.extra.fields;
  if (fields && typeof fields === "object") {
    const text = (fields as Record<string, unknown>)[field];
    if (typeof text === "string" && text) return text;
  }
  return null;
}

export function EditDialog({
  paramKey,
  params,
  onClose,
}: {
  paramKey: string;
  params: PlatformParameter[];
  onClose: () => void;
}) {
  const param = params.find((p) => p.key === paramKey);
  const update = useUpdatePlatformParameter();
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [serverErrors, setServerErrors] = useState<{ value?: string; reason?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);

  if (!param) return null;

  const touchedValue = value.trim() !== "";
  const touchedReason = reason.trim() !== "";
  const local = validateParameterInput(param, value, reason);
  const valid = !local.value && !local.reason;
  const valueError = serverErrors.value ?? (touchedValue ? local.value : null);
  const reasonError = serverErrors.reason ?? (touchedReason ? local.reason : null);
  const today = parameterValueLabel(param, param.value);
  const flag = isFlagParameter(param);

  const handleSave = async () => {
    if (!valid) return;
    setServerErrors({});
    setFormError(null);
    const next = Number(value.trim());
    try {
      await update.mutateAsync({
        key: param.key,
        value: next,
        reason: reason.trim(),
        expectedVersion: param.version,
      });
      toast.success(savedMessage(param, next));
      onClose();
    } catch (error) {
      const e = apiErrorOf(error);
      if (e.status === 409) {
        setFormError("Alguém mudou este valor agora há pouco. Atualizamos a tela: confira e salve de novo.");
      } else if (e.status === 422 || e.status === 400) {
        const v = fieldMessage(e, "value");
        const r = fieldMessage(e, "reason");
        if (v || r) setServerErrors({ ...(v ? { value: v } : {}), ...(r ? { reason: r } : {}) });
        else setFormError(e.message ?? "Não foi possível salvar. O que você digitou continua aqui. Tente de novo.");
      } else {
        setFormError(
          e.status === 403
            ? SUPER_ADMIN_ONLY_HINT
            : "Não foi possível salvar. O que você digitou continua aqui. Tente de novo.",
        );
      }
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !update.isPending && !open && onClose()}>
      <DialogContent role="dialog" aria-modal="true" aria-labelledby="parameter-dialog-title">
        <DialogHeader>
          <DialogTitle id="parameter-dialog-title">Alterar: {param.label}</DialogTitle>
          <DialogDescription>Hoje: {today}</DialogDescription>
        </DialogHeader>
        <div data-testid="parameter-dialog-body" className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
          {param.help && <p className="text-xs text-[#737373]">{param.help}</p>}
          <div className="space-y-1">
            {flag ? <Label>Novo valor</Label> : <Label htmlFor="parameter-value">Novo valor</Label>}
            {flag ? (
              <ChoicePills<"" | "0" | "1">
                aria-label="Novo valor"
                value={value as "" | "0" | "1"}
                options={[
                  { value: "1", label: "Sim" },
                  { value: "0", label: "Não" },
                ]}
                onChange={(next) => {
                  setValue(next);
                  setServerErrors((s) => ({ ...s, value: undefined }));
                }}
              />
            ) : (
              <div className="flex items-center gap-2">
                <Input
                  id="parameter-value"
                  type="number"
                  inputMode="numeric"
                  min={param.min}
                  max={param.max}
                  step={1}
                  autoComplete="off"
                  value={value}
                  aria-describedby="parameter-value-hint"
                  aria-invalid={!!valueError}
                  onChange={(event) => {
                    setValue(event.target.value);
                    setServerErrors((s) => ({ ...s, value: undefined }));
                  }}
                />
                {param.unit && <span className="text-sm text-[#737373]">{param.unit}</span>}
              </div>
            )}
            <p id="parameter-value-hint" className="text-xs text-[#737373]">
              {valueError ? <span className="text-red-600">{valueError}</span> : rangeHint(param)}
            </p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="parameter-reason">Motivo (obrigatório)</Label>
            <textarea
              id="parameter-reason"
              rows={3}
              maxLength={PARAMETER_REASON_MAX}
              value={reason}
              aria-describedby="parameter-reason-hint"
              aria-invalid={!!reasonError}
              onChange={(event) => {
                setReason(event.target.value);
                setServerErrors((s) => ({ ...s, reason: undefined }));
              }}
              className={TEXTAREA_CLASS}
            />
            <p id="parameter-reason-hint" className="text-xs text-red-600">
              {reasonError}
            </p>
          </div>
          <p className="text-xs text-[#737373]">{changeScopeNote(param.key, today)}</p>
        </div>
        {formError && (
          <p role="alert" className="mt-3 text-xs text-red-600">
            {formError}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={update.isPending}>
            Voltar
          </Button>
          <Button onClick={handleSave} disabled={!valid || update.isPending}>
            {update.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {valid ? saveButtonLabel(param, Number(value.trim())) : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function HistoryDialog({ param, onClose }: { param: PlatformParameter; onClose: () => void }) {
  const changes = useParameterChanges(param.key, true);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent role="dialog" aria-modal="true" aria-labelledby="parameter-history-title">
        <DialogHeader>
          <DialogTitle id="parameter-history-title">Histórico: {param.label}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[55vh] overflow-y-auto text-sm">
          {changes.isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-neutral-400" />
          ) : changes.isError ? (
            <p className="text-xs text-red-600">Não foi possível atualizar agora.</p>
          ) : (changes.data ?? []).length === 0 ? (
            <p className="text-xs text-[#737373]">
              Nenhuma mudança ainda. Valor inicial: {parameterValueLabel(param, param.defaultValue)}.
            </p>
          ) : (
            <ol className="space-y-2">
              {(changes.data ?? []).map((change, index) => (
                <li key={`${change.createdAt}-${index}`} className="rounded-md bg-[#f7f7f7] px-2.5 py-2 text-xs text-[#1d1d1b]">
                  {changeLine(change, param.unit, param.key)}
                </li>
              ))}
            </ol>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

