"use client";

import { useId } from "react";
import { ExternalLink, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCents } from "@/lib/money";
import type { useSendRenewalDocuments } from "@/modules/admin/application/use-admin-subscriptions";
import { httpsUrlOrNull } from "@/modules/admin/domain/plan-charge";
import { renewalChargeErrorMessage } from "@/modules/admin/domain/plan-price";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type {
  RenewalDocuments,
  RenewalNote,
  SendRenewalDocumentsResult,
} from "@/modules/admin/infrastructure/subscriptions-api";

const TOUCH = "h-auto min-h-11 w-full whitespace-normal py-2 sm:min-h-9 sm:w-auto";

const SEND_FAILED = "Não deu para enviar a cobrança e a nota. Tente de novo.";

/** Situação da nota do Pix em aberto. */
function noteLine(note: RenewalNote | null): string {
  if (!note) return "Nota fiscal ainda não emitida.";
  if (note.status === "ISSUED") return `Nota fiscal nº ${note.number ?? "—"} emitida.`;
  if (note.status === "FAILED") {
    return `A nota fiscal não saiu${note.failureReason ? `: ${note.failureReason}` : "."}`;
  }
  return "Nota fiscal em processamento na prefeitura. Quando sair, vai para a empresa por e-mail.";
}

/** Por que a nota não foi pedida, quando não foi. */
function outcomeProblem(result: SendRenewalDocumentsResult): string | null {
  if (result.nfseOutcome === "OTHER_NOTE_ALIVE") {
    return "A nota não foi emitida: já existe outra nota desta mensalidade, de um Pix antigo com outro valor ou período. Cancele a antiga na Asaas e, quando o cancelamento sair, envie de novo.";
  }
  if (result.nfseOutcome === "DISABLED") {
    return "A emissão de nota fiscal da mensalidade está desligada no servidor.";
  }
  if (result.nfseOutcome === "FAILED" && !result.nfse) {
    return "A nota fiscal não foi pedida. Envie de novo em alguns minutos.";
  }
  return null;
}

/** Dentro do Pix em aberto: a situação da nota e o botão de enviar (ou reenviar). */
export function RenewalDocumentsPanel({
  chargeId,
  documents,
  send,
  busy,
  onSend,
}: {
  chargeId: string;
  documents: RenewalDocuments;
  send: ReturnType<typeof useSendRenewalDocuments>;
  busy: boolean;
  onSend: () => void;
}) {
  // A leitura pode ainda ser do Pix anterior: a nota dela não é a deste.
  const note = documents.chargeId === chargeId ? documents.nfse : null;
  const pdf = note?.status === "ISSUED" ? httpsUrlOrNull(note.pdfUrl) : null;
  // O resultado só vale para o Pix que foi enviado.
  const mine = send.variables?.chargeId === chargeId;
  const result = mine ? (send.data ?? null) : null;
  const problem = result ? outcomeProblem(result) : null;

  return (
    <div className="space-y-2 rounded-md border border-neutral-200 bg-white p-3 text-sm">
      <p className="font-medium">Cobrança em PDF e nota fiscal</p>
      <p className="break-words text-neutral-600">{noteLine(note)}</p>
      {result?.email.sent && (
        <p className="break-words rounded-md bg-green-50 px-3 py-2 text-green-800">
          {`Cobrança enviada para ${result.email.to}.`}
        </p>
      )}
      {mine && send.isError && (
        <p role="alert" className="break-words rounded-md bg-red-50 px-3 py-2 text-red-800">
          {renewalChargeErrorMessage(apiErrorOf(send.error), SEND_FAILED)}
        </p>
      )}
      {result && !result.email.sent && (
        <p role="alert" className="break-words rounded-md bg-red-50 px-3 py-2 text-red-800">
          {result.email.error ?? SEND_FAILED}
        </p>
      )}
      {problem && (
        <p role="alert" className="break-words rounded-md bg-amber-50 px-3 py-2 text-amber-800">
          {problem}
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button variant="outline" className={TOUCH} disabled={busy} onClick={onSend}>
          {send.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Mail className="w-4 h-4" aria-hidden="true" />
          )}
          {note && note.status !== "FAILED"
            ? "Enviar a cobrança de novo"
            : "Enviar cobrança e nota fiscal"}
        </Button>
        {pdf && (
          <Button asChild variant="outline" className={TOUCH}>
            <a href={pdf} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              Abrir a nota
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}

/** A nota sai antes do pagamento e o e-mail vai para o cliente: sempre com confirmação. */
export function SendDocumentsDialog({
  generating,
  amountInCents,
  documents,
  note,
  busy,
  onClose,
  onConfirm,
  onOnlyPix,
}: {
  /** `true` = ainda não há Pix: ele é gerado antes. */
  generating: boolean;
  amountInCents: number;
  documents: RenewalDocuments;
  note: RenewalNote | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
  onOnlyPix: () => void;
}) {
  const titleId = useId();
  const value = formatCents(amountInCents);
  const issuesNote = !note || note.status === "FAILED";
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        role="dialog"
        aria-labelledby={titleId}
        className="max-h-[88vh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle id={titleId}>
            {generating
              ? "Gerar o Pix e enviar à empresa?"
              : issuesNote
                ? "Enviar cobrança e nota fiscal?"
                : "Enviar a cobrança de novo?"}
          </DialogTitle>
          <DialogDescription>
            {documents.emailTo
              ? `A cobrança de ${value} em PDF, com o Pix, vai agora para ${documents.emailTo}.`
              : "A empresa não tem e-mail no cadastro: a cobrança não será enviada."}
            {issuesNote
              ? ` A nota fiscal de ${value} é emitida antes do pagamento e vai em outro e-mail quando a prefeitura autorizar. Se a empresa não pagar, a nota precisa ser cancelada na Asaas.`
              : " A nota fiscal não é emitida de novo."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" className={TOUCH} disabled={busy} onClick={onClose}>
            Voltar
          </Button>
          {generating && (
            <Button variant="outline" className={TOUCH} disabled={busy} onClick={onOnlyPix}>
              Só gerar o Pix
            </Button>
          )}
          <Button className={TOUCH} disabled={busy} onClick={onConfirm}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {generating ? "Gerar e enviar" : "Enviar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
