"use client";

import { RefundTypeSelector } from "@/components/shared/refund-type-selector";
import { formatCents } from "@/lib/money";
import type { CancelChoice, CancellationPreview } from "@/modules/admin/infrastructure/cancellation-settlement-api";
import type { RefundType } from "@/modules/admin/infrastructure/admin-api";

/** Motivo de quem escolhe um valor diferente do da regra: 5 letras ou mais (a API confere de novo). */
export const OVERRIDE_REASON_MIN = 5;

/** O valor escolhido diverge do da regra? Integral sem custo (3 h ou mais) é a própria regra. */
export function needsOverrideReason(choice: CancelChoice, preview: CancellationPreview | null): boolean {
  if (!preview || !preview.paid) return false;
  // Serviço já começado: a regra não existe, qualquer valor escolhido pede o motivo.
  if (!preview.ruleApplies) return true;
  if (choice === "RULE") return false;
  if (choice === "FULL" && preview.tier === "FREE") return false;
  return true;
}

const hours = (minutes: number) => {
  const m = Math.max(0, minutes);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h} h ${m % 60} min` : `${m} min`;
};

/** A conta da regra, com o que cada número é e de onde vem. */
function ruleLines(p: CancellationPreview): string[] {
  const b = p.breakdown;
  if (!p.paid || !b) return [];
  const pago = `Pago pela empresa: ${formatCents(b.paymentInCents)} (remuneração ${formatCents(b.netInCents)} + taxa de serviço ${formatCents(b.feeInCents)} + custo do meio de pagamento ${formatCents(b.paymentCostInCents)} + seguro ${formatCents(b.insuranceInCents)}). Vem do pagamento da vaga.`;
  if (p.tier === "FREE") {
    return [
      pago,
      p.chargedOnInvoiceInCents != null
        ? "Havia antecedência suficiente: nada entra na fatura desta vaga."
        : `Devolução integral: ${formatCents(p.refundToContractorInCents)} (tudo o que foi pago, conforme o Quadro Resumo do contrato).`,
    ];
  }
  const lines = [
    pago,
    `O freelancer recebe ${formatCents(p.freelancerReceivesInCents)}: parte combinada da remuneração ${formatCents(b.netInCents)} (parâmetro cancellation.freelancer_share_pct).`,
    `A Freela retém ${formatCents(p.appRetainsInCents)}: parte da taxa de serviço ${formatCents(b.feeInCents)} (parâmetros cancellation.app_retention_pct).`,
  ];
  if (p.chargedOnInvoiceInCents != null) {
    lines.push(
      `Entram na fatura da empresa ${formatCents(p.chargedOnInvoiceInCents)} (freelancer + retenção); ${formatCents(p.waivedInCents ?? 0)} deixam de ser cobrados.`,
    );
  } else {
    lines.push(
      `A empresa recebe de volta ${formatCents(p.refundToContractorInCents)} = pago ${formatCents(b.paymentInCents)} − freelancer − retenção.`,
    );
  }
  return lines;
}

/**
 * Escolha do cancelamento no Admin quando a API tem a regra das 3 horas ligada: a opção "Pela regra do
 * contrato" (recomendada) com a prévia em reais, ou "Outra opção" (as de hoje), que pede o motivo.
 * Sem a prévia (chave desligada), quem usa isto mostra o seletor de hoje no lugar.
 */
export function CancellationRulePicker({
  preview,
  choice,
  onChoice,
  overrideReason,
  onOverrideReason,
  invoiced,
  disabled,
}: {
  preview: CancellationPreview;
  choice: CancelChoice;
  onChoice: (c: CancelChoice) => void;
  overrideReason: string;
  onOverrideReason: (v: string) => void;
  invoiced: boolean;
  disabled?: boolean;
}) {
  // Serviço já começado (ou com check-in): a regra das 3 horas não vale. Sem "recomendado": só a
  // escolha do valor, com o motivo.
  const ruleApplies = preview.ruleApplies;
  const other = !ruleApplies || choice !== "RULE";
  const lines = ruleLines(preview);
  const needReason = needsOverrideReason(choice, preview);
  return (
    <div className="space-y-3" data-testid="cancellation-rule-picker">
      {!ruleApplies && (
        <div className="rounded-lg border border-[#eca826] bg-[#eca826]/10 p-3" data-testid="rule-not-applicable">
          <p className="text-sm font-semibold text-[#1d1d1b]">{preview.texts.title}</p>
          <p className="text-xs text-[#1d1d1b]">{preview.texts.body}</p>
        </div>
      )}
      {ruleApplies && (
      <div
        className={`rounded-lg border p-3 ${other ? "border-[#e5e5e5]" : "border-[#eca826] bg-[#eca826]/10"}`}
      >
        <button
          type="button"
          onClick={() => onChoice("RULE")}
          disabled={disabled}
          aria-pressed={!other}
          className="w-full text-left disabled:opacity-50"
        >
          <span className="block text-sm font-semibold text-[#1d1d1b]">
            Pela regra do contrato (recomendado)
          </span>
          <span className="block text-xs text-[#737373]">
            {preview.tier === "SHORT_NOTICE"
              ? `Em cima da hora: faltam ${hours(preview.minutesToStart)} e o prazo sem custo era de ${preview.minNoticeHours} h.`
              : `Sem custo: faltam ${hours(preview.minutesToStart)} e o prazo sem custo é de ${preview.minNoticeHours} h.`}
          </span>
        </button>
        {!other && (
          <div className="mt-2 max-h-[55vh] overflow-y-auto" data-testid="rule-lines">
            {preview.paid ? (
              <ul className="list-disc space-y-1 pl-4 text-xs text-[#1d1d1b]">
                {lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#1d1d1b]">{preview.texts.body}</p>
            )}
          </div>
        )}
      </div>
      )}
      <div>
        {ruleApplies && (
          <button
            type="button"
            onClick={() => onChoice(other ? choice : "FULL")}
            disabled={disabled}
            aria-pressed={other}
            className="text-sm font-medium text-[#737373] underline disabled:opacity-50"
          >
            Outra opção
          </button>
        )}
        {other && (
          <div className="mt-2 space-y-2" data-testid="override-area">
            <RefundTypeSelector
              value={(choice === "RULE" ? "PARTIAL_50" : choice) as RefundType}
              onChange={(v) => onChoice(v)}
              invoiced={invoiced}
              disabled={disabled}
            />
            {needReason && (
              <div>
                <label className="block text-sm font-medium text-[#1d1d1b] mb-1">
                  Por que este valor, e não o da regra? <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={overrideReason}
                  onChange={(e) => onOverrideReason(e.target.value)}
                  rows={2}
                  disabled={disabled}
                  aria-label="Motivo de não seguir a regra"
                  placeholder="Ex.: a empresa avisou por telefone antes do prazo e o freelancer concordou."
                  className="w-full rounded-lg border border-[#e5e5e5] px-3 py-2 text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-red-500/30"
                />
                <p className="text-xs text-[#737373] mt-1">
                  Mínimo {OVERRIDE_REASON_MIN} caracteres. Fica gravado no acerto do cancelamento.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Aviso depois de cancelar com a regra ligada: o que cada parte recebe (sem palavra de vínculo). */
export function cancellationResultMessage(
  c: {
    tier: "FREE" | "SHORT_NOTICE";
    freelancerReceivesInCents: number;
    refundToContractorInCents: number;
    appRetainsInCents: number;
  },
  invoiced: boolean,
): string {
  if (c.tier === "FREE") {
    return invoiced
      ? "Vaga cancelada sem custo. Nada entra na fatura."
      : `Vaga cancelada sem custo. A empresa recebe de volta ${formatCents(c.refundToContractorInCents)}.`;
  }
  const retem = c.appRetainsInCents > 0 ? `, a Freela retém ${formatCents(c.appRetainsInCents)}` : "";
  return invoiced
    ? `Vaga cancelada em cima da hora. O freelancer recebe ${formatCents(c.freelancerReceivesInCents)}${retem}; entram na fatura da empresa ${formatCents(c.freelancerReceivesInCents + c.appRetainsInCents)}.`
    : `Vaga cancelada em cima da hora. O freelancer recebe ${formatCents(c.freelancerReceivesInCents)}${retem} e a empresa recebe de volta ${formatCents(c.refundToContractorInCents)}.`;
}
