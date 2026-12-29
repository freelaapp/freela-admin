"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Circle, Loader2, Minus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatInstantBrt } from "@/modules/admin/application/invoice-presentation";
import {
  OPERATION_POLL_MS,
  useInvoiceOperationDecision,
} from "@/modules/admin/application/use-admin-billing";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type {
  AdminInvoiceDetail,
  InvoiceOperationDecision,
  InvoiceOperationResult,
  InvoiceOperationView,
  InvoiceRef,
} from "@/modules/admin/infrastructure/billing-api";
import { ActionDialog, ReasonField, ResendDialog, useReason } from "./invoice-action-dialogs";

export const WAITING_TEXT =
  "A prefeitura costuma levar alguns minutos por nota. Pode fechar esta tela: o sistema continua sozinho. As faturas seguem como estão até ela responder.";

const UNANSWERED_TEXT =
  "Não veio resposta do servidor. O pedido pode ter chegado: confira o andamento antes de repetir.";

const invoiceHref = (id: string) => `/financeiro/faturas/${encodeURIComponent(id)}`;

const LINK_CLASS = "font-medium text-[#1d1d1b] underline underline-offset-2";

/**
 * O aviso de juntada pronta: o Pix antigo já foi cancelado, e a loja só recebe o
 * novo se alguém reenviar. O mesmo texto para a resposta na hora, o "Tentar de
 * novo" e a releitura; o `id` impede o aviso repetido.
 */
export function toastMerged(target: InvoiceRef | null, openInvoice: (id: string) => void) {
  if (!target) {
    toast.success("Faturas juntadas. Reenvie a cobrança: o Pix antigo não vale mais.");
    return;
  }
  toast.success(
    `Faturas juntadas. Clique em Reenviar cobrança na fatura ${target.number}: o Pix que a loja recebeu não vale mais.`,
    {
      id: `invoice-merged-${target.id}`,
      duration: 15000,
      action: { label: "Abrir fatura", onClick: () => openInvoice(target.id) },
    },
  );
}

/**
 * O passo do Pix já começou (mesmo parado no meio): o código que a loja recebeu
 * pode ter sido cancelado, e desfazer cria outro, sem avisar a loja.
 */
const pixTouched = (operation: InvoiceOperationResult | null) =>
  !!operation?.steps.some(
    (step) => step.key === "PIX" && ["DONE", "NOW", "FAILED"].includes(step.state),
  );

const UNDONE_PIX_TEXT =
  "O Pix que a loja recebeu pode não valer mais. Clique em Reenviar cobrança nas faturas que seguem em aberto.";

/** A operação que a releitura da fatura viu terminar. */
export function announceFinished(
  operation: InvoiceOperationView,
  openInvoice: (id: string) => void,
) {
  const { id, kind, status, targetInvoice } = operation;
  if (status === "DONE" && kind === "MERGE") toastMerged(targetInvoice, openInvoice);
  if (status === "ABORTED" && pixTouched(operation)) {
    toast.warning("A operação foi desfeita.", {
      id: `invoice-undone-${id}`,
      description: UNDONE_PIX_TEXT,
      duration: Infinity,
      closeButton: true,
    });
  }
}

/** Reenvio da cobrança registrado na trilha depois que a operação terminou. */
const resentAfter = (detail: AdminInvoiceDetail, finishedAt: string | null) =>
  !!finishedAt &&
  detail.auditTrail.some(
    (entry) => entry.action === "RESEND" && Date.parse(entry.at) > Date.parse(finishedAt),
  );

const NOTICE_CLASS = "space-y-2 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-2.5 text-[#b45309]";

/** Botão que abre o mesmo diálogo de reenvio das ações da fatura. */
function ResendButton({ detail }: { detail: AdminInvoiceDetail }) {
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(0);
  if (!detail.actions.resend.enabled) return null;
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setOpening((n) => n + 1);
          setOpen(true);
        }}
        className="min-h-11 w-full sm:min-h-0 sm:w-auto"
      >
        Reenviar cobrança
      </Button>
      {open && <ResendDialog key={opening} detail={detail} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * O que falta reenviar. Juntada pronta: a fatura que ficou. Desfeita depois do
 * Pix: cada fatura que segue em aberto. Na própria fatura, o aviso sai quando ela
 * deixa de estar em aberto ou a cobrança é reenviada; na fatura que foi juntada,
 * a tela não sabe do reenvio e o texto diz "se ainda não foi".
 */
function ResendNotice({
  detail,
  operation,
}: {
  detail: AdminInvoiceDetail;
  operation: InvoiceOperationView;
}) {
  const { kind, status, targetInvoice, finishedAt } = operation;
  const merged = kind === "MERGE" && status === "DONE" && !!targetInvoice;
  const undone = status === "ABORTED" && pixTouched(operation);
  if (!merged && !undone) return null;
  if (merged && targetInvoice.id !== detail.invoice.id) {
    return (
      <p className={NOTICE_CLASS}>
        Se a cobrança ainda não foi reenviada, reenvie na fatura{" "}
        <Link href={invoiceHref(targetInvoice.id)} className={LINK_CLASS}>
          {targetInvoice.number}
        </Link>
        : o Pix que a loja recebeu não vale mais.
      </p>
    );
  }
  const { number, status: invoiceStatus } = detail.invoice;
  if (invoiceStatus !== "ISSUED" || resentAfter(detail, finishedAt)) return null;
  return (
    <div className={NOTICE_CLASS}>
      <p>
        {merged
          ? `Reenvie a cobrança na fatura ${number}: o Pix que a loja recebeu não vale mais.`
          : `Reenvie a cobrança da fatura ${number}: o Pix que a loja recebeu pode não valer mais.`}
      </p>
      <ResendButton detail={detail} />
    </div>
  );
}

/** Na fatura que foi juntada: onde os serviços dela estão agora. */
export function MergedIntoNotice({ invoice }: { invoice: InvoiceRef }) {
  return (
    <p
      data-testid="merged-into"
      className="rounded-xl border border-[#fde68a] bg-[#fffbeb] p-3 text-sm text-[#b45309]"
    >
      Esta fatura foi juntada à fatura{" "}
      <Link href={invoiceHref(invoice.id)} className={LINK_CLASS}>
        {invoice.number}
      </Link>
      . Nada a pagar aqui.
    </p>
  );
}

/** O estado do passo em palavra: a cor e o ícone não dizem sozinhos. */
const STEP_STATES: Record<string, { text: string; icon: typeof Check; className: string }> = {
  DONE: { text: "Feito", icon: Check, className: "text-[#15803d]" },
  NOW: { text: "Agora", icon: Loader2, className: "text-[#b45309]" },
  WAITING: { text: "Falta", icon: Circle, className: "text-[#737373]" },
  FAILED: { text: "Parou aqui", icon: X, className: "text-[#b91c1c]" },
  SKIPPED: { text: "Não foi feito", icon: Minus, className: "text-[#737373]" },
};

const UNKNOWN_STEP = { text: "", icon: Circle, className: "text-[#737373]" };

interface Decision {
  key: InvoiceOperationDecision;
  label: string;
  title: string;
  allowed: (operation: InvoiceOperationView) => boolean;
  description: (operation: InvoiceOperationView) => string;
}

/** Os textos de confirmação (contrato 07, 9.7). */
const DECISIONS: Decision[] = [
  {
    key: "retry",
    label: "Tentar de novo",
    title: "Tentar a operação de novo?",
    allowed: (o) => o.canRetry,
    description: () =>
      "A operação continua de onde parou. Se a prefeitura recusou uma nota, o cancelamento é pedido outra vez.",
  },
  {
    key: "abandon",
    label: "Desistir da operação",
    title: "Desistir da operação?",
    allowed: (o) => o.canAbandon,
    description: (o) => {
      const cancel = o.kind === "CANCEL";
      const text = `${cancel ? "A fatura continua em aberto" : "As faturas continuam separadas"}. Se alguma nota já foi cancelada, sai outra igual, com número novo.`;
      if (!pixTouched(o)) return text;
      return `${text} O Pix que a loja recebeu pode não valer mais: depois de desistir, clique em Reenviar cobrança${cancel ? "" : " nas duas faturas"}.`;
    },
  },
  {
    key: "close",
    label: "Encerrar com pendência",
    title: "Encerrar com pendência?",
    allowed: (o) => o.canClose,
    description: () =>
      "Nada mais será feito sozinho nesta fatura. Escreva o que ficou para resolver.",
  },
];

/**
 * O andamento de juntar ou cancelar (contrato 07, 9.6 e 9.7): a operação aberta
 * ou a última. Situação, passos e botões são os que a API manda.
 */
export function InvoiceOperationProgress({
  detail,
  operation,
}: {
  detail: AdminInvoiceDetail;
  operation: InvoiceOperationView;
}) {
  const invoiceId = detail.invoice.id;
  const [open, setOpen] = useState<InvoiceOperationDecision | null>(null);
  // Cada abertura remonta o diálogo: motivo limpo.
  const [opening, setOpening] = useState(0);
  const { kind, sourceInvoice, targetInvoice, steps, status } = operation;
  const running = status === "RUNNING";
  const waitingCityHall =
    running && steps.some((step) => step.key === "NFSE_CANCEL" && step.state === "NOW");
  const buttons = DECISIONS.filter((decision) => decision.allowed(operation));
  const chosen = DECISIONS.find((decision) => decision.key === open);

  const reference = (invoice: InvoiceRef) =>
    invoice.id === invoiceId ? (
      <span className="font-medium">{invoice.number}</span>
    ) : (
      <Link href={invoiceHref(invoice.id)} className={LINK_CLASS}>
        {invoice.number}
      </Link>
    );

  return (
    <div className="space-y-3 text-sm">
      <div className="space-y-1">
        {sourceInvoice && (
          <p className="text-[#1d1d1b]">
            {kind === "CANCEL" ? "Cancelar a fatura " : "Juntar a fatura "}
            {reference(sourceInvoice)}
            {targetInvoice && (
              <>
                {" na "}
                {reference(targetInvoice)}
              </>
            )}
          </p>
        )}
        {operation.statusLabel && (
          <p role="status" className="font-semibold text-[#1d1d1b]">
            {operation.statusLabel}
          </p>
        )}
      </div>

      <ResendNotice detail={detail} operation={operation} />

      <ol className="space-y-2">
        {steps.map((step, index) => {
          const { text, icon: Icon, className } = STEP_STATES[step.state] ?? UNKNOWN_STEP;
          return (
            <li key={`${index}-${step.key}`} className="flex gap-2">
              <Icon
                aria-hidden="true"
                className={`mt-0.5 h-4 w-4 shrink-0 ${className} ${step.state === "NOW" ? "animate-spin" : ""}`}
              />
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="flex flex-wrap gap-x-2 text-[#1d1d1b]">
                  <span>{step.label}</span>
                  {text && <span className={`text-xs ${className}`}>{text}</span>}
                </p>
                {step.detail && <p className={`text-xs ${className}`}>{step.detail}</p>}
              </div>
            </li>
          );
        })}
      </ol>

      {waitingCityHall && <p className="text-[#525252]">{WAITING_TEXT}</p>}
      {running && (
        <p className="text-xs text-[#737373]">
          {`Esta tela se atualiza sozinha a cada ${OPERATION_POLL_MS / 1000} segundos enquanto a operação anda.`}
        </p>
      )}

      <p className="text-xs text-[#737373] [overflow-wrap:anywhere]">
        {[
          `Pedido por ${operation.requestedBy ?? "—"}${
            operation.createdAt ? ` em ${formatInstantBrt(operation.createdAt)}` : ""
          }`,
          operation.finishedAt ? `Terminou em ${formatInstantBrt(operation.finishedAt)}` : null,
          operation.reason ? `Motivo: "${operation.reason}"` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>

      {buttons.length > 0 && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {buttons.map(({ key, label }) => (
            <Button
              key={key}
              variant="outline"
              size="sm"
              onClick={() => {
                setOpening((n) => n + 1);
                setOpen(key);
              }}
              className="min-h-11 w-full sm:min-h-0 sm:w-auto"
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      {chosen && (
        <DecisionDialog
          key={opening}
          decision={chosen}
          operation={operation}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

/** O aviso de depois, pelo que a API respondeu. Só `DONE` diz que concluiu. */
function announce(
  decision: InvoiceOperationDecision,
  result: InvoiceOperationResult | null,
  operation: InvoiceOperationView,
  openInvoice: (id: string) => void,
) {
  const detail = result?.steps.find((step) => step.detail)?.detail ?? undefined;
  const sticky = { description: detail, duration: Infinity, closeButton: true };
  // Pix já mexido: o detalhe da API ("Nada foi cancelado") enganaria.
  const touched = pixTouched(operation) || pixTouched(result);
  // O `id` é o do aviso da releitura: os dois não empilham.
  const resend = {
    id: `invoice-undone-${operation.id}`,
    description: UNDONE_PIX_TEXT,
    duration: Infinity,
    closeButton: true,
  };
  switch (result?.status) {
    case "DONE":
      if (operation.kind === "MERGE") toastMerged(operation.targetInvoice, openInvoice);
      else toast.success("Operação concluída.");
      break;
    case "RUNNING":
      if (decision === "abandon" && touched) {
        toast.info("Pedido registrado. A operação está sendo desfeita.", resend);
      } else {
        toast.info("Pedido registrado. A operação está em andamento.", { description: detail });
      }
      break;
    case "ATTENTION":
      toast.warning("A operação parou e precisa de atenção.", sticky);
      break;
    case "ABORTED":
      // Quem desistiu pediu isto; nas outras ações, a operação voltou atrás sozinha.
      if (decision === "abandon") {
        toast.success("Operação desfeita.", touched ? resend : { description: detail });
      } else {
        // Ninguém pediu: o motivo da API fica, com o reenvio em seguida.
        toast.error(
          "A operação foi desfeita.",
          touched
            ? { ...resend, description: [detail, UNDONE_PIX_TEXT].filter(Boolean).join(" ") }
            : sticky,
        );
      }
      break;
    case "CLOSED":
      toast.info("Operação encerrada com pendência.", { description: detail });
      break;
    default:
      toast.info("Pedido registrado. Confira o andamento.");
  }
}

function DecisionDialog({
  decision,
  operation,
  onClose,
}: {
  decision: Decision;
  operation: InvoiceOperationView;
  onClose: () => void;
}) {
  const mutation = useInvoiceOperationDecision(operation.id, decision.key);
  const router = useRouter();
  const { reason, setReason, valid } = useReason();
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  // A operação pode andar com o diálogo aberto: vale o botão de agora.
  const allowed = decision.allowed(operation);

  const submit = async () => {
    if (submitting.current || !allowed) return;
    submitting.current = true;
    setError(null);
    try {
      const result = await mutation.mutateAsync({ reason: reason.trim() });
      announce(decision.key, result, operation, (id) => router.push(invoiceHref(id)));
      onClose();
    } catch (err) {
      const { status, code, message } = apiErrorOf(err);
      if (code === "FEATURE_DISABLED") {
        toast.error(message ?? "Juntar e cancelar fatura está desligado no servidor.");
        onClose();
      } else if (status === null || status >= 500) {
        setError(UNANSWERED_TEXT);
      } else {
        setError(message ?? "Não foi possível concluir. Tente de novo.");
      }
    } finally {
      submitting.current = false;
    }
  };

  return (
    <ActionDialog
      title={decision.title}
      description={decision.description(operation)}
      submitLabel={decision.label}
      pendingLabel="Enviando..."
      submitTone="neutral"
      closeLabel="Voltar"
      canSubmit={valid && allowed}
      pending={mutation.isPending}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      {!allowed && !mutation.isPending && (
        <p className="text-sm text-[#b45309]">
          Esta opção não vale mais. Feche e confira o andamento.
        </p>
      )}
      <ReasonField value={reason} onChange={setReason} />
    </ActionDialog>
  );
}
