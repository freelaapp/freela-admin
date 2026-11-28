"use client";

import { useEffect, useRef, useState } from "react";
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
import { RotationBadgeLine } from "./rotation-badge";
import { ReserveAutoSwapNotice } from "./reserve-auto-swap-notice";
import { SupportAuthorizationDialog } from "@/app/(auth)/fila-do-suporte/_components/support-authorization-dialog";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type { RotationView } from "@/modules/admin/infrastructure/rotation-api";
import type {
  AdminChooseBody,
  AdminChooseResult,
} from "@/modules/admin/infrastructure/selection-round-api";
import {
  chooseBillingLine,
  chooseConfirmLabel,
  chooseErrorMessage,
  chooseSuccessText,
  isTransientError,
  type PayWay,
} from "@/modules/admin/application/selection-round-presentation";

/**
 * F2.1 (ruling de completude de 25/11): com a chave da F2 ligada, a API responde 422 com este
 * código quando o suporte escolhe titular e suplentes no lugar da empresa sem dizer quem dela
 * autorizou. O diálogo de quem autorizou toma o lugar desta confirmação e reenvia o mesmo pedido.
 */
const AUTORIZACAO_EXIGIDA = "SUPPORT_AUTHORIZATION_REQUIRED";

/** O pedido que voltou com o 422, como foi enviado (o reenvio é o mesmo, com `authorization`). */
interface Autorizando {
  principal: ChosenPerson;
  reserves: ChosenPerson[];
}

/** Quem foi marcado. `rotation` (F3) mostra o selo do limite de turnos e a liberação usada. */
export interface ChosenPerson {
  id: string;
  name: string;
  rotation?: RotationView | null;
}

/**
 * Confirmação do "Escolher titular e suplentes" (UX de 05/11 noite §4.3): mostra os 3 nomes e o que
 * acontece, com o texto de fatura ou de Pix. Monte só com o diálogo aberto. Erro: a mensagem
 * fica aqui dentro, o diálogo não fecha e a marcação continua. Sucesso: avisa e chama `onDone`.
 */
export function ChooseConfirmDialog({
  vacancyId,
  subtitle,
  company,
  valueLabel,
  way,
  principal,
  reserves,
  maxReserves,
  autoFill,
  approvalActive = false,
  othersCount,
  roundInProgress,
  submit,
  busy,
  filled,
  lastError,
  onFail,
  onClose,
  onDone,
}: {
  vacancyId: string;
  /** "Atendente · sex 06/11, das 17h". */
  subtitle: string;
  company: string;
  /** O valor da vaga, já formatado (o mesmo do resumo do modal). */
  valueLabel: string;
  way: PayWay;
  principal: ChosenPerson;
  /** Os suplentes marcados, na ordem de chamada (sem lugares vazios). */
  reserves: ChosenPerson[];
  maxReserves: number;
  autoFill: boolean;
  /** F2: o OK da empresa está ativo na API; o aviso da troca automática ganha o complemento. */
  approvalActive?: boolean;
  /** Os outros candidatos pendentes, que passam a "Não selecionado". */
  othersCount: number;
  /** A rodada está perguntando ou com as opções na empresa. */
  roundInProgress: boolean;
  /**
   * A aprovação (a mutação mora no pai: a trava vale mesmo se este diálogo for remontado). F2.1: o
   * reenvio depois do 422 SUPPORT_AUTHORIZATION_REQUIRED leva `authorization`.
   */
  submit: (body: AdminChooseBody) => Promise<AdminChooseResult>;
  busy: boolean;
  /** A vaga já foi preenchida (talvez por esta aprovação, com a resposta perdida). */
  filled?: string | null;
  /** O último erro de uma aprovação anterior (este diálogo pode ter sido remontado). */
  lastError?: string | null;
  onFail?: (message: string) => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(false);
  // F2.1: o pedido que a API devolveu pedindo quem da empresa autorizou (diálogo aberto).
  const [autorizando, setAutorizando] = useState<Autorizando | null>(null);
  // Trava síncrona: dois cliques no mesmo tick passam antes de `busy` virar true.
  const inFlight = useRef(false);
  const first = principal.name.split(" ")[0] ?? principal.name;
  const missing = Math.max(0, maxReserves - reserves.length);

  // A vaga foi preenchida enquanto o diálogo de quem autorizou estava aberto: volta à confirmação,
  // que mostra o aviso e não deixa aprovar.
  useEffect(() => {
    if (filled) setAutorizando(null);
  }, [filled]);

  const close = () => {
    if (busy) return;
    onClose();
  };

  const aprovado = (pedido: Autorizando, result: AdminChooseResult) => {
    toast.success(
      chooseSuccessText({
        principalName: pedido.principal.name,
        reserveNames: pedido.reserves.map((r) => r.name),
        billing: result.billing,
        autoFill,
      }),
    );
    onDone();
  };

  const confirm = async () => {
    if (busy || inFlight.current || filled) return;
    inFlight.current = true;
    setError(null);
    const pedido: Autorizando = { principal, reserves };
    try {
      const result = await submit({
        principalCandidacyId: principal.id,
        reserveCandidacyIds: reserves.map((r) => r.id),
      });
      aprovado(pedido, result);
    } catch (err) {
      const api = apiErrorOf(err);
      if (api.status === 422 && api.code === AUTORIZACAO_EXIGIDA) {
        // F2.1: nada foi aprovado; o diálogo de quem autorizou reenvia o mesmo titular e suplentes.
        setRetry(false);
        setAutorizando(pedido);
        return;
      }
      const message = chooseErrorMessage(err);
      setError(message);
      onFail?.(message);
      setRetry(isTransientError(err));
    } finally {
      inFlight.current = false;
    }
  };

  if (autorizando && !filled) {
    const pedido = autorizando;
    return (
      <SupportAuthorizationDialog
        vacancyId={vacancyId}
        title={`Aprovar ${pedido.principal.name} em nome da empresa?`}
        facts={[
          pedido.reserves.length > 0
            ? `Titular: ${pedido.principal.name}. Suplentes: ${pedido.reserves.map((r, i) => `${i + 1} ${r.name}`).join(" · ")}.`
            : `Titular: ${pedido.principal.name}. Sem suplentes escolhidos.`,
          chooseBillingLine(way, company, valueLabel, pedido.principal.name),
        ]}
        done="escolha feita"
        confirmLabel={chooseConfirmLabel(way)}
        onConfirm={async (authorization) => {
          const result = await submit({
            principalCandidacyId: pedido.principal.id,
            reserveCandidacyIds: pedido.reserves.map((r) => r.id),
            authorization,
          });
          aprovado(pedido, result);
        }}
        onClose={() => setAutorizando(null)}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(next) => !next && close()} className="max-w-lg">
      <DialogContent
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`escolher-titulo-${vacancyId}`}
        className="p-4 sm:p-6"
      >
        <DialogClose onClick={close} />
        <DialogHeader>
          <DialogTitle>
            <span id={`escolher-titulo-${vacancyId}`}>Aprovar {principal.name} para trabalhar?</span>
          </DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-4 overflow-y-auto text-sm text-[#1d1d1b]">
          <dl className="space-y-1">
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-[#737373]">Titular (vai trabalhar)</dt>
              <dd className="font-semibold">
                {principal.name}
                <div className="font-normal">
                  <RotationBadgeLine rotation={principal.rotation} />
                </div>
              </dd>
            </div>
            {Array.from({ length: maxReserves }, (_, i) => (
              <div key={i} className="flex flex-wrap gap-x-2">
                <dt className="text-[#737373]">Suplente {i + 1}</dt>
                <dd className="font-semibold">
                  {reserves[i]?.name ?? "—"}
                  <div className="font-normal">
                    <RotationBadgeLine rotation={reserves[i]?.rotation} />
                  </div>
                </dd>
              </div>
            ))}
          </dl>

          <div>
            <p className="mb-1 font-medium">Ao aprovar:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>{chooseBillingLine(way, company, valueLabel, principal.name)}</li>
              <li>
                {first} recebe o aviso de que foi escolhido(a) e confirma a presença pelo link, como sempre.
              </li>
              {reserves.length > 0 && (
                <li>
                  {reserves.map((r) => r.name.split(" ")[0]).join(" e ")} não{" "}
                  {reserves.length > 1 ? "recebem" : "recebe"} mensagem: só se forem chamados para substituir.
                </li>
              )}
              {othersCount > 0 && (
                <li>
                  Os outros {othersCount} candidato{othersCount === 1 ? "" : "s"} passam a &quot;Não
                  selecionado&quot;{way === "PIX" ? " (se a aprovação provisória estiver ligada, só depois do pagamento)" : ""}.
                </li>
              )}
              {missing > 0 && autoFill && (
                <li>
                  {missing === 1 ? "O suplente que falta" : `Os ${missing} suplentes que faltam`} o sistema escolhe
                  sozinho depois do pagamento, na ordem do Freela.
                </li>
              )}
              {missing > 0 && !autoFill && (
                <li>
                  {reserves.length === 0 ? "A vaga fica sem suplentes." : `A vaga fica com ${reserves.length} suplente${reserves.length === 1 ? "" : "s"}.`}
                </li>
              )}
              <li>
                A seleção desta vaga termina.
                {roundInProgress ? " Quem confirmou e não ficou entre os escolhidos recebe o aviso de sempre." : ""}
              </li>
              <li>Fica registrado que foi o suporte.</li>
            </ul>
          </div>

          {reserves.length > 0 && <ReserveAutoSwapNotice approvalActive={approvalActive} />}

          <p className="text-xs text-[#737373]">
            Os suplentes dá para trocar depois, na seção Suplentes. Para tirar {first}, só pelo Desvincular da
            vaga.
          </p>
          {filled && (
            <p role="alert" className="text-sm font-medium text-red-600">
              {filled}
            </p>
          )}
          {(error ?? lastError) && (
            <p role="alert" className="text-sm text-red-600">
              {error ?? lastError}
            </p>
          )}
        </div>
        <DialogFooter className="flex-col-reverse sm:flex-row">
          <Button
            variant="outline"
            onClick={close}
            disabled={busy}
            className="min-h-11 w-full border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7] sm:w-auto"
          >
            {filled ? "Fechar" : "Voltar"}
          </Button>
          <Button
            onClick={() => void confirm()}
            disabled={busy || Boolean(filled)}
            className="min-h-11 w-full bg-[#eca826] text-[#1d1d1b] hover:bg-[#d99a20] disabled:opacity-50 sm:w-auto"
          >
            {busy ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Aprovando...
              </>
            ) : retry && (error ?? lastError) ? (
              "Tentar de novo"
            ) : (
              chooseConfirmLabel(way)
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
