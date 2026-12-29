"use client";

import { useId, useRef, useState, type MutableRefObject } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  dayLabel,
  formatBrl,
  formatInstantBrt,
  periodLabel,
} from "@/modules/admin/application/invoice-presentation";
import {
  useInvoiceOperationPreview,
  useRefreshBilling,
  useStartInvoiceOperation,
} from "@/modules/admin/application/use-admin-billing";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type {
  AdminInvoiceDetail,
  InvoiceOperationKind,
  InvoiceOperationPreview,
  InvoiceOperationResult,
  InvoiceSide,
  MergeCandidate,
} from "@/modules/admin/infrastructure/billing-api";
import { ActionDialog, newRequestId, ReasonField, useReason } from "./invoice-action-dialogs";
import { toastMerged, WAITING_TEXT } from "./invoice-operation-progress";

const MERGE_LABEL = "Juntar com outra fatura";
const CANCEL_LABEL = "Cancelar fatura";

const FIXED_NOTICE: Record<InvoiceOperationKind, string> = {
  MERGE:
    "A loja não é avisada agora. Depois de pronto, clique em Reenviar cobrança: o Pix que ela recebeu não vale mais.",
  CANCEL:
    "A loja não é avisada agora. O Pix que ela recebeu não vale mais; a próxima fatura chega com outro.",
};

const UNANSWERED_TEXT =
  "Não veio resposta do servidor. O pedido pode ter chegado: antes de repetir, confira o andamento na fatura.";

const PREVIEW_CHANGED =
  "A prévia mudou desde que você abriu. Confira o que vai acontecer agora e confirme de novo.";

/** O que volta a ser cobrado: fatura só com mensalidade não tem serviço. */
const comingBack = (serviceCount: number | undefined) =>
  serviceCount === 0 ? "Os itens voltam" : "Os serviços voltam";

/** O pedido que ficou sem resposta: o mesmo corpo repete o mesmo id. */
type UnansweredRequest = { body: string; id: string } | null;

/**
 * "Juntar com outra fatura" e "Cancelar fatura" (contrato 07, 9.7). Só
 * aparecem quando a API manda `actions.merge` / `actions.cancel`.
 */
export function InvoiceOperationActions({ detail }: { detail: AdminInvoiceDetail }) {
  const [open, setOpen] = useState<InvoiceOperationKind | null>(null);
  // Cada abertura remonta o diálogo: motivo limpo e prévia nova.
  const [opening, setOpening] = useState(0);
  // Fora do diálogo: fechar e reabrir não troca o id de um pedido sem resposta.
  const request = useRef<UnansweredRequest>(null);
  const baseId = useId();
  const { merge, cancel } = detail.actions;
  const buttons = [
    ...(merge ? [{ kind: "MERGE" as const, label: MERGE_LABEL, state: merge }] : []),
    ...(cancel ? [{ kind: "CANCEL" as const, label: CANCEL_LABEL, state: cancel }] : []),
  ];
  if (buttons.length === 0) return null;

  return (
    <div className="mt-3 space-y-1.5 border-t border-[#f2f2f2] pt-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {buttons.map(({ kind, label, state }) => (
          <Button
            key={kind}
            variant="outline"
            size="sm"
            disabled={!state.enabled}
            aria-describedby={!state.enabled && state.reason ? `${baseId}-${kind}` : undefined}
            onClick={() => {
              setOpening((n) => n + 1);
              setOpen(kind);
            }}
            className="min-h-11 w-full sm:min-h-0 sm:w-auto"
          >
            {label}
          </Button>
        ))}
      </div>
      {buttons.map(({ kind, label, state }) =>
        !state.enabled && state.reason ? (
          <p key={kind} id={`${baseId}-${kind}`} className="text-xs text-[#737373]">
            {`${label}: ${state.reason}`}
          </p>
        ) : null,
      )}
      {open && (
        <OperationDialog
          key={opening}
          detail={detail}
          kind={open}
          request={request}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

/** O aviso de depois, pelo que a API respondeu. Só `DONE` diz que ficou pronto. */
function announce(
  kind: InvoiceOperationKind,
  { status, steps, sourceInvoice, targetInvoice }: InvoiceOperationResult,
  openInvoice: (id: string) => void,
  serviceCount: number,
) {
  const detail = steps.find((s) => s.detail)?.detail ?? null;
  const sticky = (description: string | null) => ({
    description: description ?? "Confira a situação na fatura.",
    duration: Infinity,
    closeButton: true,
  });

  if (status === "DONE") {
    if (kind === "CANCEL") {
      const name = sourceInvoice ? `Fatura ${sourceInvoice.number}` : "Fatura";
      toast.success(`${name} cancelada. ${comingBack(serviceCount)} para a próxima fatura.`);
    } else {
      toastMerged(targetInvoice, openInvoice);
    }
  } else if (status === "RUNNING") {
    const now = steps.find((s) => s.state === "NOW")?.key;
    toast.info("Pedido registrado. A operação está em andamento.", {
      description:
        detail ?? (now === "NFSE_CANCEL" ? WAITING_TEXT : "O sistema continua sozinho."),
      duration: 15000,
    });
  } else if (status === "ATTENTION") {
    toast.warning("A operação parou e precisa de atenção.", sticky(detail));
  } else if (status === "ABORTED") {
    toast.error("A operação foi desfeita.", sticky(detail));
  } else {
    toast.info("Pedido registrado. Confira a situação na fatura.");
  }
}

function OperationDialog({
  detail,
  kind,
  request,
  onClose,
}: {
  detail: AdminInvoiceDetail;
  kind: InvoiceOperationKind;
  request: MutableRefObject<UnansweredRequest>;
  onClose: () => void;
}) {
  const { id: invoiceId, number } = detail.invoice;
  const merge = kind === "MERGE";
  const candidates = detail.actions.merge?.candidates ?? [];
  const [targetId, setTargetId] = useState(() =>
    merge && candidates.length === 1 ? candidates[0].id : "",
  );
  const chosen = !merge || targetId !== "";
  const preview = useInvoiceOperationPreview(
    invoiceId,
    merge ? { kind, targetInvoiceId: targetId } : { kind },
    { enabled: chosen },
  );
  const mutation = useStartInvoiceOperation(invoiceId);
  const refreshBilling = useRefreshBilling();
  const router = useRouter();
  const { reason, setReason, valid } = useReason();
  const [error, setError] = useState<string | null>(null);
  // Mexe em cobrança e nota: o clique duplo não manda dois pedidos.
  const submitting = useRef(false);
  const unanswered = useRef(false);
  // Relendo a prévia antes de enviar.
  const [checking, setChecking] = useState(false);

  const data = chosen && !preview.isError ? preview.data : undefined;
  const ready = !!data?.allowed && !preview.isFetching;

  const close = () => {
    // Sem resposta, a operação pode existir: a tela atrás é lida de novo.
    if (unanswered.current) void refreshBilling();
    onClose();
  };

  const submit = async () => {
    if (!data || !ready || submitting.current) return;
    submitting.current = true;
    setError(null);
    const body = {
      ...(merge ? { targetInvoiceId: targetId } : {}),
      reason: reason.trim(),
      expected: data.expected,
    };
    const key = JSON.stringify([invoiceId, kind, body]);
    const replay = request.current?.body === key;
    try {
      // A API só compara totais e itens: notas, Pix e repasses podem ter mudado
      // sem isso. A repetição de um pedido sem resposta vai como foi, sem reler.
      if (!replay) {
        setChecking(true);
        const fresh = await preview.refetch();
        setChecking(false);
        // Com erro, o próprio quadro da prévia mostra; nada é enviado.
        if (fresh.isError || !fresh.data) return;
        if (JSON.stringify(fresh.data) !== JSON.stringify(data)) {
          setError(PREVIEW_CHANGED);
          return;
        }
      }
      if (request.current?.body !== key) request.current = { body: key, id: newRequestId() };
      const result = await mutation.mutateAsync({ ...body, requestId: request.current.id });
      // Respondido: confirmar de novo é outro pedido, e não a repetição deste.
      request.current = null;
      announce(
        kind,
        result,
        (target) => router.push(`/financeiro/faturas/${encodeURIComponent(target)}`),
        data.source.before.serviceCount,
      );
      onClose();
    } catch (err) {
      // A mensagem da API primeiro: os textos fixos das outras ações falam de
      // faturamento, ajuste e código Pix.
      const { status, code, message } = apiErrorOf(err);
      const noAnswer =
        status === null || (status >= 500 && code !== "CHARGE_PROVIDER_UNAVAILABLE");
      if (!noAnswer) request.current = null;
      if (code === "FEATURE_DISABLED") {
        toast.error(message ?? "Juntar e cancelar fatura está desligado no servidor.");
        onClose();
      } else if (noAnswer) {
        unanswered.current = true;
        setError(UNANSWERED_TEXT);
      } else {
        setError(message ?? "Não foi possível concluir. Tente de novo.");
        // A tela está velha: prévia nova, e a pessoa confirma outra vez.
        if (status === 409) void preview.refetch();
      }
    } finally {
      submitting.current = false;
    }
  };

  return (
    <ActionDialog
      title={merge ? `Juntar a fatura ${number} com outra` : `Cancelar a fatura ${number}?`}
      description={
        merge
          ? `A fatura ${number} entra na fatura escolhida e deixa de existir.`
          : `${comingBack(data?.source.before.serviceCount)} para a próxima fatura.`
      }
      submitLabel={merge ? "Juntar faturas" : CANCEL_LABEL}
      pendingLabel="Enviando..."
      submitTone="neutral"
      closeLabel="Voltar"
      canSubmit={valid && ready}
      pending={checking || mutation.isPending}
      error={error}
      onSubmit={submit}
      onClose={close}
    >
      {merge && (
        <CandidateSelect
          candidates={candidates}
          value={targetId}
          disabled={checking || mutation.isPending}
          onChange={(value) => {
            setTargetId(value);
            setError(null);
          }}
        />
      )}
      {!chosen ? (
        <p className="text-sm text-[#737373]">Escolha a fatura para ver a prévia.</p>
      ) : preview.isError ? (
        <div className="space-y-2 text-sm">
          <p role="alert" className="text-[#b91c1c]">
            {apiErrorOf(preview.error).message ?? "Não foi possível calcular a prévia."}
          </p>
          <Button variant="outline" size="sm" onClick={() => preview.refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : !data ? (
        <p role="status" className="text-sm text-[#737373]">
          Calculando a prévia...
        </p>
      ) : (
        <Preview preview={data} readAt={preview.dataUpdatedAt} onRefresh={() => preview.refetch()} />
      )}
      <ReasonField value={reason} onChange={setReason} />
    </ActionDialog>
  );
}

function CandidateSelect({
  candidates,
  value,
  disabled,
  onChange,
}: {
  candidates: MergeCandidate[];
  value: string;
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Juntar em qual fatura</Label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-base text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/30 sm:min-h-9 sm:text-sm"
      >
        <option value="">Escolha a fatura</option>
        {candidates.map((c) => (
          <option key={c.id} value={c.id}>
            {`${c.number} · ${formatBrl(c.totalInCents)} · vence ${dayLabel(c.dueDate)}`}
          </option>
        ))}
      </select>
      <p className="text-xs text-[#737373]">
        Só aparecem faturas em aberto, com o mesmo CNPJ e o mesmo vencimento.
      </p>
    </div>
  );
}

/** A prévia como veio: a tela não soma, não recalcula e não inventa efeito. */
function Preview({
  preview,
  readAt,
  onRefresh,
}: {
  preview: InvoiceOperationPreview;
  /** Quando o painel leu a prévia. */
  readAt: number;
  onRefresh: () => void;
}) {
  if (!preview.allowed) {
    return (
      <div className="space-y-2 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-2.5 text-sm text-[#b45309]">
        <div role="alert">
          <p className="font-medium">Não dá para fazer agora:</p>
          <ul className="mt-1 space-y-1">
            {preview.blockers.map((blocker) => (
              <li key={`${blocker.code}-${blocker.message}`}>{blocker.message}</li>
            ))}
          </ul>
        </div>
        <Button variant="outline" size="sm" onClick={onRefresh}>
          Atualizar prévia
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-3 text-sm">
      <div className="space-y-2">
        <Side {...preview.source} />
        {preview.target && <Side {...preview.target} />}
        <p className="text-[#525252] [overflow-wrap:anywhere]">{`Conta: ${preview.totalCalc}`}</p>
        <p className="text-xs text-[#737373]">
          {`Fonte: prévia do servidor de ${formatInstantBrt(new Date(readAt).toISOString())}. Nada é gravado antes de você confirmar.`}
        </p>
      </div>
      <div>
        <h3 className="font-semibold text-[#1d1d1b]">O que vai acontecer</h3>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-[#1d1d1b]">
          {preview.effects.map((effect) => (
            <li key={effect}>{effect}</li>
          ))}
        </ul>
      </div>
      <p className="rounded-lg bg-[#fffbeb] p-2.5 text-[#b45309]">{FIXED_NOTICE[preview.kind]}</p>
    </div>
  );
}

const STATUS_TEXT: Record<string, string> = {
  ISSUED: "Em aberto",
  CANCELLED: "Cancelada",
};

const sideText = (side: InvoiceSide) =>
  [
    STATUS_TEXT[side.status] ?? side.status,
    formatBrl(side.totalInCents),
    `${side.lineCount} ${side.lineCount === 1 ? "item" : "itens"}`,
    `${side.serviceCount} ${side.serviceCount === 1 ? "serviço" : "serviços"}`,
    `período ${periodLabel(side.periodStart, side.periodEnd)}`,
    `vence ${dayLabel(side.dueDate)}`,
  ].join(" · ");

function Side({ before, after }: { before: InvoiceSide; after: InvoiceSide }) {
  return (
    <div className="rounded-lg border border-[#e5e5e5] p-2.5">
      <p className="font-medium text-[#1d1d1b]">{before.number}</p>
      <p className="mt-0.5 text-xs text-[#525252]">{`Hoje: ${sideText(before)}`}</p>
      <p className="mt-0.5 text-xs text-[#1d1d1b]">{`Depois: ${sideText(after)}`}</p>
    </div>
  );
}
