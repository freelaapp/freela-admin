"use client";

import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DIALOG_BODY,
  DIALOG_FIT,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { formatCents } from "@/lib/money";
import { useFeesToReview, useReturnFee } from "@/modules/admin/application/use-admin-offers";
import { brtDayLabel } from "@/modules/admin/domain/plan-price";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  returnFeeErrorMessage,
  type FeeToReview,
} from "@/modules/admin/infrastructure/offers-api";
import { useAuth } from "@/modules/auth/application/use-auth";

/** O que a devolução credita (contrato 02, 1.6): sempre a taxa fixa inteira. */
const RETURN_LABEL = formatCents(1490);
const REASON_MAX = 300;

const REASONS: Record<string, { title: string; explanation: string }> = {
  TO_RETURN: {
    title: "A devolver",
    explanation: "A contratação entrou na cota e a taxa já tinha sido paga.",
  },
  FROZEN: {
    title: "Congelada: sem prova e sem resposta",
    explanation: "Ninguém disse se a pessoa foi. Nada é devolvido antes dessa decisão.",
  },
  NO_OUTCOME: {
    title: "Sem desfecho há 7 dias",
    explanation: "A vaga foi paga e o serviço segue sem resultado.",
  },
};

/** `AAAA-MM-DD` já é o dia; um instante vira o dia de Brasília. */
function dayOf(value: string): string {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return date ? `${date[3]}/${date[2]}/${date[1]}` : brtDayLabel(value);
}

const storeOf = (fee: FeeToReview) => fee.storeName || "Empresa sem nome na resposta";
const vacancyOf = (fee: FeeToReview) => fee.title || `Vaga ${fee.vacancyId}`;

/** Taxas que alguém do financeiro precisa olhar (contrato 02, 3.3). */
export function FeesToReviewTab() {
  const fees = useFeesToReview();
  const mayReturn = useAuth().hasPermission("FINANCE") === true;
  const [returning, setReturning] = useState<FeeToReview | null>(null);

  if (fees.isPending) {
    return (
      <p className="py-10 text-center text-neutral-500">
        <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
        Carregando…
      </p>
    );
  }

  if (fees.isError) {
    return (
      <div role="alert" className="space-y-3 py-10 text-center">
        <p className="text-neutral-700">Não conseguimos carregar as taxas a conferir.</p>
        <Button variant="outline" className="h-11 sm:h-9" onClick={() => fees.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  const items = fees.data?.items ?? [];
  const unreadable = fees.data?.unreadable ?? 0;

  return (
    <div className="space-y-3">
      {unreadable > 0 && (
        <p role="note" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {unreadable} taxa(s) vieram em formato que o painel não lê e não aparecem aqui. Avise o
          suporte técnico.
        </p>
      )}
      {!mayReturn && items.some((fee) => fee.reviewReason === "TO_RETURN") && (
        <p role="note" className="text-sm text-neutral-600">
          Só quem tem a permissão Financeiro devolve a taxa.
        </p>
      )}
      {items.length === 0 && unreadable === 0 && (
        <p className="py-10 text-center text-neutral-500">Nenhuma taxa para conferir.</p>
      )}

      <ul className="space-y-3">
        {items.map((fee) => {
          const reason = REASONS[fee.reviewReason];
          return (
            <li
              key={fee.vacancyId}
              className="flex flex-col gap-3 rounded-lg border border-[#e5e5e5] bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1 text-sm break-words">
                <p className="font-medium">{reason?.title ?? `Outro motivo (${fee.reviewReason})`}</p>
                {reason && <p className="text-neutral-600">{reason.explanation}</p>}
                <p>{storeOf(fee)}</p>
                <p className="text-neutral-600 tabular-nums">
                  {vacancyOf(fee)}
                  {fee.serviceDate ? ` · Turno em ${dayOf(fee.serviceDate)}` : ""}
                  {typeof fee.amountInCents === "number"
                    ? ` · Taxa da contratação: ${formatCents(fee.amountInCents)}`
                    : ""}
                </p>
                {fee.note && <p className="text-neutral-500">{fee.note}</p>}
              </div>
              {mayReturn && fee.reviewReason === "TO_RETURN" && (
                <Button
                  variant="outline"
                  className="h-11 w-full shrink-0 sm:h-9 sm:w-auto"
                  onClick={() => setReturning(fee)}
                >
                  Devolver {RETURN_LABEL}
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      {returning && mayReturn && (
        <ReturnDialog
          key={returning.vacancyId}
          fee={returning}
          onClose={() => setReturning(null)}
        />
      )}
    </div>
  );
}

/** Motivo obrigatório e confirmação com o nome de quem recebe. */
function ReturnDialog({ fee, onClose }: { fee: FeeToReview; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const giveBack = useReturnFee();
  // Trava na hora do clique: o `isPending` só chega na renderização seguinte, e
  // dois cliques seguidos passariam os dois.
  const sending = useRef(false);
  const text = reason.trim();

  const confirm = () => {
    if (!text || sending.current) return;
    sending.current = true;
    giveBack.mutate(
      { vacancyId: fee.vacancyId, reason: text },
      {
        onSuccess: onClose,
        onError: () => {
          sending.current = false;
        },
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !giveBack.isPending && onClose()}>
      <DialogContent role="dialog" aria-modal="true" className={DIALOG_FIT}>
        <DialogHeader>
          <DialogTitle>Devolver {RETURN_LABEL}?</DialogTitle>
          <DialogDescription>
            O valor volta para a carteira de {storeOf(fee)}, pela vaga {vacancyOf(fee)}. Não dá para
            desfazer por aqui.
          </DialogDescription>
        </DialogHeader>

        <div className={`space-y-2 ${DIALOG_BODY}`}>
          <Label htmlFor="motivo-devolucao">Motivo da devolução</Label>
          <textarea
            id="motivo-devolucao"
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full resize-none rounded-md border border-[#e5e5e5] bg-white px-3 py-2 text-base text-[#1d1d1b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d1d1b] sm:text-sm"
          />
          {giveBack.isError && (
            <p role="alert" className="text-sm text-red-700">
              {returnFeeErrorMessage(apiErrorOf(giveBack.error))}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            className="h-11 sm:h-9"
            disabled={giveBack.isPending}
            onClick={onClose}
          >
            Voltar
          </Button>
          <Button
            className="h-auto min-h-11 whitespace-normal sm:min-h-9"
            disabled={!text || giveBack.isPending}
            onClick={confirm}
          >
            {giveBack.isPending && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
            Confirmar devolução de {RETURN_LABEL}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
