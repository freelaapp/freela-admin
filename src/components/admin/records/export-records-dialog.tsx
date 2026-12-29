"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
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
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type { RecordsSubject } from "@/modules/admin/infrastructure/hiring-record-api";
import { useExportSubjectFile, useLegalHolds } from "@/modules/admin/application/use-hiring-record";
import { ContractorPicker } from "@/components/shared/contractor-picker";
import { legalHoldKindLabel } from "@/modules/admin/application/ficha-presentation";
import {
  exportErrorText,
  validateExportForm,
  type ExportFormErrors,
} from "@/modules/admin/application/records-export-presentation";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subject: RecordsSubject;
  /** Nome do freelancer ou da empresa, para o título. */
  subjectName: string;
  /** "records" = Exportar registros (A5); "invitations" = Baixar CSV dos convites (A1). */
  target?: "records" | "invitations";
  /** Período inicial (AAAA-MM-DD). */
  initialFrom?: string;
  initialTo?: string;
  /**
   * Opções do "Só com {empresa}" (no freelancer) ou "Só com {freelancer}" (na empresa). Sem elas, no
   * freelancer, o diálogo procura a empresa no banco; na empresa, o filtro não aparece.
   */
  filterOptions?: Array<{ id: string; name: string }>;
  initialFilterId?: string | null;
}

/**
 * Exportar registros (risco trabalhista F4, 6.3; A5; `ux-f3-f4.md` §5.4, com o Q13): período, filtro
 * opcional e o motivo (10 letras ou mais) ou uma retenção aberta. É SÍNCRONO: o arquivo sai na hora,
 * por blob com `Authorization` (sem "preparando em segundo plano", que o Q13 descartou). O motivo vai
 * no corpo do `POST`, nunca na URL.
 */
export function ExportRecordsDialog({
  open,
  onOpenChange,
  subject,
  subjectName,
  target = "records",
  initialFrom = "",
  initialTo = "",
  filterOptions,
  initialFilterId = null,
}: Props) {
  const ids = { from: useId(), to: useId(), filter: useId(), reason: useId(), hold: useId() };
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [filterId, setFilterId] = useState(initialFilterId ?? "");
  const [reason, setReason] = useState("");
  const [holdId, setHoldId] = useState("");
  const [errors, setErrors] = useState<ExportFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const holdSubjectType = subject.kind === "provider" ? "PROVIDER" : "CONTRACTOR";
  const holdSubjectId = subject.kind === "provider" ? subject.providerGlobalId : subject.contractorId;
  const holds = useLegalHolds(holdSubjectType, holdSubjectId, open);
  const openHolds = (holds.data ?? []).filter((h) => !h.closedAt);
  const exporter = useExportSubjectFile(subject, target);
  // No freelancer, a empresa é procurada no banco; com `filterOptions`, a lista vem de quem abriu.
  const pickCompany = subject.kind === "provider" && !filterOptions;
  const options = filterOptions ?? [];

  const filterLabel = subject.kind === "provider" ? "Só com a empresa" : "Só com o freelancer";
  const title = target === "records" ? `Exportar registros · ${subjectName}` : `Baixar CSV dos convites · ${subjectName}`;

  const submit = () => {
    setServerError(null);
    const found = validateExportForm({ from, to, reason, legalHoldId: holdId || null });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    exporter.mutate(
      {
        from,
        to,
        ...(subject.kind === "provider"
          ? { contractorId: filterId || null }
          : { providerGlobalId: filterId || null }),
        reason: holdId ? null : reason,
        legalHoldId: holdId || null,
      },
      {
        onSuccess: () => {
          toast.success("Arquivo baixado.");
          onOpenChange(false);
        },
        onError: (err) => setServerError(exportErrorText(apiErrorOf(err))),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !exporter.isPending && onOpenChange(o)}>
      <DialogContent role="dialog" aria-modal="true" aria-label={title}>
        <DialogClose onClick={() => !exporter.isPending && onOpenChange(false)} />
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            O arquivo sai na hora e fica registrado quem baixou, quando e por quê.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1 text-sm">
          <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <legend className="mb-1 text-sm font-medium text-[#1d1d1b]">Período: de / até</legend>
            <div className="space-y-1">
              <Label htmlFor={ids.from}>De</Label>
              <Input
                id={ids.from}
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                aria-invalid={!!errors.from}
              />
              {errors.from && <p className="text-xs text-red-600">{errors.from}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor={ids.to}>Até</Label>
              <Input
                id={ids.to}
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                aria-invalid={!!errors.to}
              />
              {errors.to && <p className="text-xs text-red-600">{errors.to}</p>}
            </div>
          </fieldset>

          {pickCompany && (
            <ContractorPicker
              label={`${filterLabel} (opcional)`}
              valueKey="id"
              value={filterId || null}
              onChange={(value) => setFilterId(value ?? "")}
              clearLabel="Todas as empresas"
            />
          )}

          {options.length > 0 && (
            <div className="space-y-1">
              <Label htmlFor={ids.filter}>{filterLabel} (opcional)</Label>
              <NativeSelect id={ids.filter} value={filterId} onChange={(e) => setFilterId(e.target.value)}>
                <option value="">Todas</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}

          {openHolds.length > 0 && (
            <div className="space-y-1">
              <Label htmlFor={ids.hold}>Retenção por processo aberta (opcional)</Label>
              <NativeSelect id={ids.hold} value={holdId} onChange={(e) => setHoldId(e.target.value)}>
                <option value="">Nenhuma: vou escrever o motivo</option>
                {openHolds.map((h) => (
                  <option key={h.id} value={h.id}>
                    {legalHoldKindLabel(h.kind)} · {h.reference}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}

          {!holdId && (
            <div className="space-y-1">
              <Label htmlFor={ids.reason}>Por que você precisa deste arquivo?</Label>
              <textarea
                id={ids.reason}
                rows={3}
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                aria-invalid={!!errors.reason}
                className="w-full rounded-lg border border-[#e5e5e5] bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
              />
              <p className="text-xs text-[#737373]">{'10 letras ou mais. Ex.: "Pedido do advogado no processo 0001234".'}</p>
              {errors.reason && <p className="text-xs text-red-600">{errors.reason}</p>}
            </div>
          )}

          {serverError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" className="min-h-11" onClick={() => onOpenChange(false)} disabled={exporter.isPending}>
            Cancelar
          </Button>
          <Button className="min-h-11" onClick={submit} disabled={exporter.isPending}>
            {exporter.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Baixar arquivo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
