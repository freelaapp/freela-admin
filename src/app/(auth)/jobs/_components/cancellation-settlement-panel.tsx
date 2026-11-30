"use client";

import { Loader2 } from "lucide-react";
import { useState, type ReactNode } from "react";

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
import { formatCents } from "@/lib/money";
import type { CancellationSettlement } from "@/modules/admin/infrastructure/cancellation-settlement-api";

/** Situação do estorno à empresa, em palavras do dia a dia. */
export const REFUND_STATE_LABEL: Record<string, string> = {
  PENDING: "Devolução em andamento",
  DONE: "Devolvido à empresa",
  FAILED: "A devolução falhou (a vaga não foi cancelada; repetir o cancelamento)",
  NONE: "Nada a devolver",
};

/** Situação do pagamento ao freelancer. DUE/SENT/PAID/FAILED/UNCERTAIN são os que pedem olhar. */
export const PAYOUT_STATE_LABEL: Record<string, string> = {
  NOT_DUE: "Nada a pagar ao freelancer",
  DUE: "A pagar (aguardando o Pix; o freelancer precisa ter chave Pix padrão)",
  SENDING: "Enviando o Pix agora",
  HELD_UNTIL_INVOICE: "Retido até a empresa pagar a fatura",
  SENT: "Pix enviado ao freelancer",
  PAID: "Pago ao freelancer (por fora)",
  FAILED: "O Pix falhou",
  UNCERTAIN: "Resultado incerto: conferir na Woovi antes de repetir",
};

const PAYOUT_TONE: Record<string, string> = {
  SENT: "bg-green-100 text-green-800",
  PAID: "bg-green-100 text-green-800",
  FAILED: "bg-red-100 text-red-800",
  UNCERTAIN: "bg-amber-100 text-amber-800",
  DUE: "bg-amber-100 text-amber-800",
};

export type SettlementAction = "retry" | "paid-externally" | "adjust";

export interface SettlementActionHandlers {
  onRetry: (settlementId: string, reason: string) => Promise<void>;
  onPaidExternally: (settlementId: string, reason: string) => Promise<void>;
  onAdjust: (
    settlementId: string,
    input: { reason: string; freelancerDeltaInCents: number; requestId: string },
  ) => Promise<void>;
}

const REASON_MIN = 5;

/** Reais digitados ("12,50", "12.5") em centavos inteiros; inválido = null. */
export function parseReaisToCents(text: string): number | null {
  const t = text.trim().replace(/^R\$\s*/, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const cents = Math.round(Number(t) * 100);
  return cents > 0 ? cents : null;
}

const TITLES: Record<SettlementAction, { title: string; text: string; confirm: string }> = {
  retry: {
    title: "Pagar de novo ao freelancer",
    text: "Envia o Pix da parte do freelancer outra vez. Use só se o pagamento falhou, ou se você conferiu na Woovi que o Pix NÃO saiu. Se ele saiu, use \"Pago por fora\".",
    confirm: "Pagar de novo",
  },
  "paid-externally": {
    title: "Marcar como pago por fora",
    text: "Registra que o freelancer já recebeu esta parte fora do sistema (ou que a Woovi mostra o Pix creditado). Nada é enviado.",
    confirm: "Marcar como pago",
  },
  adjust: {
    title: "Ajustar o acerto",
    text: "Cria uma linha nova de ajuste (o acerto original não muda): a Freela paga a mais ao freelancer. O total do freelancer nunca passa do valor combinado.",
    confirm: "Ajustar e pagar",
  },
};

function ActionDialog({
  action,
  targetId,
  settlement,
  handlers,
  onClose,
}: {
  action: SettlementAction;
  /** O acerto original ou uma linha de ajuste (cada uma é paga à parte). */
  targetId: string;
  settlement: CancellationSettlement;
  handlers: SettlementActionHandlers;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  // Uma chave por abertura do diálogo: um segundo clique no mesmo pedido não paga de novo.
  const [requestId] = useState(() => `adm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const cfg = TITLES[action];
  const cents = action === "adjust" ? parseReaisToCents(amount) : 0;
  const limit = settlement.amounts.netInCents - settlement.freelancerTotalInCents;
  const ready = reason.trim().length >= REASON_MIN && (action !== "adjust" || (cents != null && cents <= limit));

  const run = async () => {
    setBusy(true);
    try {
      if (action === "retry") await handlers.onRetry(targetId, reason.trim());
      else if (action === "paid-externally") await handlers.onPaidExternally(targetId, reason.trim());
      else await handlers.onAdjust(settlement.id, { reason: reason.trim(), freelancerDeltaInCents: cents ?? 0, requestId });
      onClose();
    } catch {
      // o chamador mostra o erro (toast); o diálogo fica aberto com o mesmo requestId
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto">
        <DialogClose onClick={() => !busy && onClose()} />
        <DialogHeader>
          <DialogTitle>{cfg.title}</DialogTitle>
          <DialogDescription>{cfg.text}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {action === "adjust" && (
            <div>
              <label className="block text-sm font-medium text-[#1d1d1b] mb-1">
                Quanto pagar a mais ao freelancer (R$) <span className="text-red-500">*</span>
              </label>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                inputMode="decimal"
                aria-label="Valor do ajuste em reais"
                placeholder="Ex.: 10,00"
                disabled={busy}
                className="w-full rounded-lg border border-[#e5e5e5] px-3 py-2 text-sm"
              />
              <p className="text-xs text-[#737373] mt-1">
                Valor combinado {formatCents(settlement.amounts.netInCents)} − já recebe{" "}
                {formatCents(settlement.freelancerTotalInCents)} = no máximo {formatCents(Math.max(0, limit))}.
              </p>
              {cents != null && cents > limit && (
                <p role="alert" className="text-xs text-red-600 mt-1">
                  Passa do máximo permitido.
                </p>
              )}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-[#1d1d1b] mb-1">
              Motivo <span className="text-red-500">*</span>
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              aria-label="Motivo"
              disabled={busy}
              className="w-full rounded-lg border border-[#e5e5e5] px-3 py-2 text-sm"
            />
            <p className="text-xs text-[#737373] mt-1">Mínimo {REASON_MIN} caracteres. Fica gravado em auditoria.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Voltar
          </Button>
          <Button onClick={run} disabled={busy || !ready}>
            {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            {cfg.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({
  label,
  value,
  source,
  children,
}: {
  label: string;
  value: string;
  source: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-0.5 border-b border-[#f0f0f0] py-1.5 sm:flex-row sm:justify-between">
      <span className="text-[#1d1d1b]">
        {label}: <strong>{value}</strong>
      </span>
      <span className="text-xs text-[#737373] sm:max-w-[55%] sm:text-right">{source}</span>
      {children ? <span className="flex flex-wrap gap-2 pt-1">{children}</span> : null}
    </li>
  );
}

/**
 * "Acerto do cancelamento" no detalhe da vaga cancelada: a conta, os parâmetros daquele dia, o estado
 * do estorno e do pagamento ao freelancer, e as ações (pagar de novo, pago por fora, ajustar).
 */
export function CancellationSettlementPanel({
  settlement,
  handlers,
  canAct = true,
}: {
  settlement: CancellationSettlement;
  handlers: SettlementActionHandlers;
  /** Pagar de novo, pago por fora e ajustar mexem em dinheiro: só com a área Financeiro. */
  canAct?: boolean;
}) {
  const [action, setAction] = useState<{ kind: SettlementAction; targetId: string } | null>(null);
  const a = settlement.amounts;
  const short = settlement.tier === "SHORT_NOTICE";
  // Vaga faturada: nada foi pago nem devolvido; o que importa é o que entra na fatura.
  const invoiced = settlement.paymentMethod === "INVOICE";
  const entraNaFatura = a.freelancerInCents + a.appRetainedInCents + a.costsRetainedInCents - a.platformTopUpInCents;
  const params = settlement.paramsSnapshot ? Object.entries(settlement.paramsSnapshot) : [];
  return (
    <section className="rounded-lg border border-[#e5e5e5] p-3 space-y-3" data-testid="settlement-panel">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-[#1d1d1b]">Acerto do cancelamento</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs ${short ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-800"}`}>
          {short ? "Em cima da hora" : "Sem custo"}
        </span>
      </div>
      <p className="text-xs text-[#737373]">
        Cancelado {settlement.initiatorKind === "ADMIN" ? "pelo suporte" : "pela empresa"} a {settlement.noticeMinutes} min do
        início; o prazo sem custo era de {settlement.minNoticeHoursApplied} h.
        {settlement.adminOverrideReason ? ` Valor diferente da regra. Motivo: ${settlement.adminOverrideReason}` : ""}
      </p>
      <ul className="text-sm" data-testid="settlement-amounts">
        <Row
          label={invoiced ? "Valor da vaga (faturada, não foi paga)" : "Pago pela empresa"}
          value={formatCents(a.paymentInCents)}
          source="Valor da vaga: remuneração + taxa de serviço + meio de pagamento + seguro"
        />
        <Row label="Freelancer" value={formatCents(a.freelancerInCents)} source={`Parte combinada da remuneração ${formatCents(a.netInCents)}`} />
        <Row label="Freela retém" value={formatCents(a.appRetainedInCents)} source={`Parte da taxa de serviço ${formatCents(a.feeInCents)}`} />
        {invoiced ? (
          <>
            <Row label="Entra na fatura da empresa" value={formatCents(entraNaFatura)} source="Freelancer + retenção da Freela + custos retidos" />
            <Row label="Deixa de ser cobrado na fatura" value={formatCents(a.refundInCents)} source="Valor da vaga − o que entra na fatura" />
          </>
        ) : (
          <Row label="Devolvido à empresa" value={formatCents(a.refundInCents)} source={a.refundReturnedInCents != null && a.refundReturnedInCents !== a.refundInCents ? `Calculado ${formatCents(a.refundInCents)}; o meio de pagamento devolveu ${formatCents(a.refundReturnedInCents)}` : "Pago − freelancer − retenção"} />
        )}
        {a.costsRetainedInCents > 0 && <Row label="Custos retidos" value={formatCents(a.costsRetainedInCents)} source="Meio de pagamento e/ou seguro (parâmetros)" />}
        {a.platformTopUpInCents > 0 && <Row label="Complemento da Freela" value={formatCents(a.platformTopUpInCents)} source="O pagamento (com cupom) era menor que a conta; a Freela completa" />}
        {settlement.adjustments.map((j) => (
          <Row key={j.id} label="Ajuste ao freelancer" value={formatCents(j.freelancerDeltaInCents)} source={`${j.reason ?? ""} — ${PAYOUT_STATE_LABEL[j.payoutState] ?? j.payoutState}`}>
            {canAct && j.actions.retry && (
              <Button size="sm" variant="outline" onClick={() => setAction({ kind: "retry", targetId: j.id })}>
                Pagar o ajuste de novo
              </Button>
            )}
            {canAct && j.actions.paidExternally && (
              <Button size="sm" variant="outline" onClick={() => setAction({ kind: "paid-externally", targetId: j.id })}>
                Ajuste pago por fora
              </Button>
            )}
          </Row>
        ))}
        {settlement.adjustments.length > 0 && (
          <Row label="Freelancer, no total" value={formatCents(settlement.freelancerTotalInCents)} source="Acerto + ajustes" />
        )}
      </ul>
      <pre className="whitespace-pre-wrap rounded bg-[#f7f7f7] p-2 text-xs text-[#1d1d1b]" data-testid="settlement-calc">
        {settlement.calc}
      </pre>
      {params.length > 0 && (
        <details className="text-xs text-[#737373]">
          <summary className="cursor-pointer">Parâmetros daquele dia</summary>
          <ul className="mt-1 max-h-[55vh] overflow-y-auto">
            {params.map(([k, v]) => (
              <li key={k}>
                {k}: {String(v)}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="space-y-1 text-sm">
        <p>
          <span className="text-[#737373]">Devolução à empresa: </span>
          {REFUND_STATE_LABEL[settlement.refundState] ?? settlement.refundState}
          {settlement.refundFailureReason ? ` (${settlement.refundFailureReason})` : ""}
        </p>
        <p>
          <span className="text-[#737373]">Pagamento ao freelancer: </span>
          <span className={`rounded-full px-2 py-0.5 text-xs ${PAYOUT_TONE[settlement.payoutState] ?? "bg-[#f0f0f0] text-[#1d1d1b]"}`} data-testid="payout-state">
            {PAYOUT_STATE_LABEL[settlement.payoutState] ?? settlement.payoutState}
          </span>
          {settlement.payoutFailureReason ? <span className="block text-xs text-[#737373]">{settlement.payoutFailureReason}</span> : null}
          {settlement.payoutAttempts > 0 ? <span className="block text-xs text-[#737373]">Tentativas: {settlement.payoutAttempts}</span> : null}
        </p>
      </div>
      {!canAct && (settlement.actions.retry || settlement.actions.paidExternally || settlement.actions.adjust) && (
        <p className="text-xs text-[#737373]" data-testid="settlement-needs-finance">
          Pagar de novo, marcar como pago por fora e ajustar são da área Financeiro.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canAct && settlement.actions.retry && (
          <Button size="sm" variant="outline" onClick={() => setAction({ kind: "retry", targetId: settlement.id })}>
            Pagar de novo
          </Button>
        )}
        {canAct && settlement.actions.paidExternally && (
          <Button size="sm" variant="outline" onClick={() => setAction({ kind: "paid-externally", targetId: settlement.id })}>
            Pago por fora
          </Button>
        )}
        {canAct && settlement.actions.adjust && (
          <Button size="sm" variant="outline" onClick={() => setAction({ kind: "adjust", targetId: settlement.id })}>
            Ajustar
          </Button>
        )}
      </div>
      {action && (
        <ActionDialog
          action={action.kind}
          targetId={action.targetId}
          settlement={settlement}
          handlers={handlers}
          onClose={() => setAction(null)}
        />
      )}
    </section>
  );
}
