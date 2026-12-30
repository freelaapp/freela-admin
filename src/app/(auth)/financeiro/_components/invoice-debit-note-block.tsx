"use client";

import { useRef, useState } from "react";
import { AlertTriangle, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { instantWithWeekday } from "@/modules/admin/application/invoice-presentation";
import {
  useFreshInvoice,
  useRefreshDebitNote,
} from "@/modules/admin/application/use-admin-billing";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  downloadAdminInvoiceDebitNoteVersionPdf,
  type AdminInvoiceDebitNote,
  type AdminInvoiceDetail,
  type DebitNoteRefreshResult,
  type DebitNoteVersion,
} from "@/modules/admin/infrastructure/billing-api";
import { ActionDialog, actionErrorMessage, ReasonField, useReason } from "./invoice-action-dialogs";

const REFRESH_LABEL = "Atualizar Nota de Débito";

const MOVED_TEXT = "A Nota de Débito mudou desde que você abriu. Confira e tente de novo.";

type Props = { detail: AdminInvoiceDetail; debitNote: AdminInvoiceDebitNote };

/** As frases da API numa linha só, sem ponto dobrado. */
const joined = (changes: string[]) => changes.map((c) => c.replace(/\.$/, "")).join("; ");

/**
 * O que a troca usa e a pessoa viu: o aviso, o total e as linhas. A API confere só
 * as frases do aviso (`expected`); o resto a tela confere antes de mandar.
 */
function seenBy({ invoice, report, debitNote }: AdminInvoiceDetail): string {
  const lines = [
    ...report.services,
    ...report.additionalHours,
    ...report.adjustments,
    ...report.credits,
  ];
  return JSON.stringify([
    debitNote?.outdated ?? [],
    invoice.totalInCents,
    lines.map((line) => `${line.lineId}:${line.amountInCents}`).sort(),
  ]);
}

function updatedText({ number, previousNumber }: DebitNoteRefreshResult): string {
  const done = "Nota de Débito atualizada.";
  if (!number) return done;
  if (!previousNumber) return `${done} Número: ${number}.`;
  return number === previousNumber
    ? `${done} O número continua ${number}.`
    : `${done} Número novo: ${number} (antes ${previousNumber}).`;
}

/**
 * Nota de Débito que não acompanha a fatura e as versões anteriores dela
 * (contrato 07, 8.2). A API só manda `debitNote` com a chave ligada, e só
 * manda `outdated` quando há o que trocar: sem isso não há botão.
 */
export function InvoiceDebitNoteBlock({ detail, debitNote }: Props) {
  const invoiceId = detail.invoice.id;
  const [open, setOpen] = useState(false);
  // Cada abertura remonta o diálogo: motivo limpo.
  const [opening, setOpening] = useState(0);
  const { outdated, versions } = debitNote;

  return (
    <div className="space-y-3 text-sm">
      {outdated.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-start gap-2 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-2.5 text-[#b45309]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {`A Nota de Débito não acompanha a fatura: ${joined(outdated)}.`}
            </span>
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setOpening((n) => n + 1);
              setOpen(true);
            }}
            className="min-h-11 w-full sm:min-h-0 sm:w-auto"
          >
            {REFRESH_LABEL}
          </Button>
        </div>
      )}

      {versions.length > 0 && <Versions invoiceId={invoiceId} versions={versions} />}

      {open && (
        <RefreshDialog key={opening} detail={detail} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}

function RefreshDialog({
  detail,
  onClose,
}: {
  detail: AdminInvoiceDetail;
  onClose: () => void;
}) {
  const invoiceId = detail.invoice.id;
  const mutation = useRefreshDebitNote(invoiceId);
  const freshInvoice = useFreshInvoice(invoiceId);
  // Guardado na abertura: a tela atrás pode recarregar com o diálogo aberto.
  const [seen] = useState(() => seenBy(detail));
  const [checking, setChecking] = useState(false);
  // Documento da loja: o clique duplo não manda duas trocas.
  const submitting = useRef(false);
  const { reason, setReason, valid } = useReason();
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      setChecking(true);
      const fresh = await freshInvoice().catch(() => null);
      setChecking(false);
      if (!fresh) {
        setError("Não foi possível conferir a fatura. Nada foi enviado; tente de novo.");
        return;
      }
      if (seenBy(fresh) !== seen) {
        toast.error(MOVED_TEXT);
        onClose();
        return;
      }
      const result = await mutation.mutateAsync({
        reason: reason.trim(),
        expected: { changes: fresh.debitNote?.outdated ?? [] },
      });
      if (result.status === "UPDATED") {
        toast.success(updatedText(result), { description: joined(result.changes) || undefined });
      } else if (result.status === "UNCHANGED") {
        toast.info("A Nota de Débito já acompanha a fatura. Nada foi trocado.");
      } else {
        toast.info("Pedido registrado. Confira a Nota de Débito na fatura.");
      }
      onClose();
    } catch (err) {
      // A mensagem da API primeiro: o "desligado" daqui não é o do faturamento.
      const { status, message } = apiErrorOf(err);
      if (message) setError(message);
      else if (status === 503) {
        setError("O servidor não respondeu. Confira a Nota de Débito antes de tentar de novo.");
      } else setError(actionErrorMessage(err));
    } finally {
      submitting.current = false;
    }
  };

  return (
    <ActionDialog
      title={`Atualizar a Nota de Débito da fatura ${detail.invoice.number}`}
      description="A versão de agora fica guardada. A loja passa a baixar a nova. Nenhum aviso é enviado."
      submitLabel={REFRESH_LABEL}
      pendingLabel="Atualizando..."
      canSubmit={valid}
      pending={checking || mutation.isPending}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      <ReasonField value={reason} onChange={setReason} />
    </ActionDialog>
  );
}

function Versions({ invoiceId, versions }: { invoiceId: string; versions: DebitNoteVersion[] }) {
  const [downloading, setDownloading] = useState<number | null>(null);

  const download = async (version: number) => {
    setDownloading(version);
    try {
      const blob = await downloadAdminInvoiceDebitNoteVersionPdf(invoiceId, version);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `nota-de-debito-versao-${version}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Liberar a URL no mesmo tique pode cancelar o download em alguns navegadores.
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (err) {
      // Pelo status: o PDF vem como blob, e o código do erro não chega.
      if (apiErrorOf(err).status === 404) {
        toast.info("Esta versão não está disponível para baixar.");
      } else {
        toast.error("Não foi possível baixar esta versão da Nota de Débito.");
      }
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div>
      <h3 className="text-xs font-semibold text-[#525252]">Versões anteriores</h3>
      <ul className="divide-y divide-[#f2f2f2]">
        {versions.map((v) => (
          <li
            key={v.version}
            className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="font-medium text-[#1d1d1b]">
                {v.number ? `Versão ${v.version} · ${v.number}` : `Versão ${v.version}`}
              </p>
              <p className="text-xs text-[#737373]">
                {[
                  v.issuedAt ? `Emitida em ${instantWithWeekday(v.issuedAt)}` : null,
                  `guardada em ${instantWithWeekday(v.replacedAt)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {v.reason && (
                <p className="text-xs text-[#525252] [overflow-wrap:anywhere]">{`Motivo: ${v.reason}`}</p>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={downloading !== null}
              onClick={() => download(v.version)}
              className="min-h-11 w-full shrink-0 sm:min-h-0 sm:w-auto"
            >
              {downloading === v.version ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              )}
              Baixar PDF
              <span className="sr-only">{` da versão ${v.version}`}</span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
