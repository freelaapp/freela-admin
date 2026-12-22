"use client";

import { useState } from "react";
import Link from "next/link";
import { Copy, ExternalLink, Loader2, QrCode, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChoicePills } from "@/components/ui/choice-pills";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatInstantDate } from "@/lib/date.utils";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { formatInstantBrt } from "@/modules/admin/application/invoice-presentation";
import {
  useActivePlanPrices,
  usePlanChargeMutations,
  usePlanCharges,
} from "@/modules/admin/application/use-admin-subscriptions";
import {
  httpsUrlOrNull,
  isCardCharge,
  pixPlanOptions,
  planChargeCardLabel,
  planChargeCancelledBy,
  planChargeOrigin,
  planChargePlanLabel,
  planChargeStatus,
} from "@/modules/admin/domain/plan-charge";
import {
  livePlanChargeValue,
  pixPlanValueText,
  withStorePrices,
} from "@/modules/admin/domain/plan-price";
import { paidAheadUpgradePixText } from "@/modules/admin/domain/subscription-notices";
import type {
  AdminPlanCharge,
  PlanCode,
  StorePlanPrices,
} from "@/modules/admin/infrastructure/subscriptions-api";

/**
 * A leitura do preço desta empresa por plano (`usePlanPrices`), como a tela precisa.
 * `data`: `undefined` = ainda não chegou (ou deu erro); `null` = API sem a rota (404).
 */
export interface StorePlanPricesRead {
  data: StorePlanPrices | null | undefined;
  isError: boolean;
  isFetching: boolean;
  refetch: () => unknown;
}

/** "21/12 às 14:32", sempre em Brasília (não no fuso do navegador). */
const at = (iso: string | null) => formatInstantBrt(iso).replace(" ", " às ");

/** O que aconteceu com a cobrança e quem a criou, em uma linha. */
function chargeStory(charge: AdminPlanCharge): string {
  const parts: string[] = [];
  switch (charge.displayStatus) {
    case "AWAITING_PAYMENT":
      parts.push(
        isCardCharge(charge)
          ? `esperando o cartão até ${at(charge.expiresAt)}`
          : `pagável até ${at(charge.expiresAt)}`,
      );
      break;
    case "PAID":
      parts.push(charge.paidAt ? `pago em ${at(charge.paidAt)}` : "pago");
      break;
    case "EXPIRED":
      parts.push(`venceu em ${at(charge.expiresAt)}`);
      break;
    case "CANCELLED": {
      const by = planChargeCancelledBy(charge.cancelledByAdminEmail);
      const when = charge.cancelledAt ? ` em ${at(charge.cancelledAt)}` : "";
      parts.push(`cancelado${when}${by ? ` ${by}` : ""}`);
      break;
    }
    case "PAID_NOT_APPLIED":
      parts.push(
        charge.paidAt
          ? `pago em ${at(charge.paidAt)}, depois de cancelado ou vencido`
          : "pago depois de cancelado ou vencido",
      );
      break;
  }
  // Cartão: contestação e estorno não mudam o plano sozinhos; a equipe decide.
  if (charge.chargebackStatus) parts.push("contestado no banco");
  if (charge.refundedAt) parts.push(`estornado em ${at(charge.refundedAt)}`);
  parts.push(planChargeOrigin(charge));
  return parts.join(" · ");
}

/** "Cartão Visa final 1234" ao lado da cobrança paga no cartão. Pix: nada. */
function CardChargeBadge({ charge }: { charge: AdminPlanCharge }) {
  const label = planChargeCardLabel(charge);
  return label ? <Badge variant="outline">{label}</Badge> : null;
}

/** Botão com a área de toque inteira no celular e do tamanho de sempre no computador. */
const TOUCH = "h-11 w-full sm:h-9 sm:w-auto";

/**
 * Cobrar por Pix na troca de plano (20/12/2026, cartão 0f9b8f97).
 *
 * É o caminho OPCIONAL: o admin escolhe o plano, gera o Pix e manda para a
 * empresa. O plano só muda quando o pagamento cair (pela API, no aviso da
 * Woovi). Trocar direto, no bloco "Trocar de plano", continua igual: um clique,
 * na hora, sem cobrança.
 *
 * - Aqui a pílula só ESCOLHE; quem gera é o botão, que mostra o valor antes.
 * - O valor é o que a API cobra: o preço combinado desta empresa para o plano,
 *   senão a mensalidade cheia da tabela de planos (21/12/2026, `planPrices`).
 *   Quais planos aparecem continua pela tabela. Depois de gerar, a tela mostra o
 *   valor gravado na cobrança, não o de agora.
 * - Enquanto há Pix pendente, a tela confere o pagamento sozinha (`usePlanCharges`).
 * - Cancelar pede confirmação: não tem desfazer.
 */
export function PlanPixSection({
  storeId,
  currentPlan,
  courtesyUntil,
  planPrices,
  paidAheadUntil,
  className,
}: {
  storeId: string;
  /** Plano de hoje da loja: o Pix é só para os planos mais caros que ele. */
  currentPlan: { code: PlanCode; monthlyPriceInCents: number };
  /** Loja em cortesia não recebe Pix: a cortesia tem de ser encerrada antes. */
  courtesyUntil: string | null;
  /**
   * Preço desta empresa por plano (08-preco-combinado.md, 8.1.4). Sem a prop, ou
   * com `data: null` (API sem a rota), vale a tabela, como antes. Enquanto não
   * chega (ou com erro), não há botão de gerar: sem o preço certo, sem Pix.
   */
  planPrices?: StorePlanPricesRead;
  /**
   * A empresa já pagou o próximo ciclo (sinal "pago adiantado"): até quando ela tem
   * o plano. Subir por Pix agora não encurta esse fim (R16). Ausente = sem aviso.
   */
  paidAheadUntil?: string | null;
  className?: string;
}) {
  const prices = useActivePlanPrices();
  const charges = usePlanCharges(storeId);
  const { generate, cancel } = usePlanChargeMutations(storeId);

  // `null` = vale a tabela (sem a prop, ou API sem a rota).
  const storePrices = planPrices?.data?.prices ?? null;
  const storePricesMissing = !!planPrices && planPrices.data === undefined;
  const storePricesFailed = storePricesMissing && planPrices?.isError === true;

  // `null` = segue a primeira opção (o plano mais barato acima do atual).
  const [choice, setChoice] = useState<PlanCode | null>(null);
  // Guardado por cobrança: se o Pix sumir com a confirmação aberta (foi pago, por
  // exemplo), ela não reabre sozinha no Pix seguinte.
  const [confirmingCancelOf, setConfirmingCancelOf] = useState<string | null>(null);
  // Imagem do QR que não carregou, por cobrança: fica só o copia e cola.
  const [brokenQrOf, setBrokenQrOf] = useState<string | null>(null);

  const live = charges.data?.live ?? null;
  const recent = charges.data?.recent ?? [];
  const latest = live ?? recent[0] ?? null;
  const earlier = recent.filter((charge) => charge.id !== latest?.id);
  const paidNotApplied = recent.some((charge) => charge.displayStatus === "PAID_NOT_APPLIED");

  // Quais planos: pela tabela (R3). O valor: o que a API cobra desta empresa.
  const options = withStorePrices(
    pixPlanOptions(prices.data, currentPlan.monthlyPriceInCents),
    storePrices,
  );
  const selected = options.find((option) => option.value === choice) ?? options[0] ?? null;
  const underCourtesy = !!courtesyUntil && new Date(courtesyUntil) > new Date();
  // Sem a lista da loja ainda, a origem do valor do Pix em aberto não é afirmada.
  // "Cancele e gere outro" só quando o bloco gera outro Pix deste plano depois.
  const canPixAgain = !underCourtesy && options.some((option) => option.value === live?.planCode);
  const liveValue =
    live && !storePricesMissing ? livePlanChargeValue(live, storePrices, canPixAgain) : null;
  const busy = generate.isPending || cancel.isPending;

  const qrUrl = live && brokenQrOf !== live.id ? httpsUrlOrNull(live.qrCodeImage) : null;
  const paymentLink = live ? httpsUrlOrNull(live.paymentLinkUrl) : null;

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Código Pix copiado.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o código e copie à mão.");
    }
  };

  return (
    <section
      aria-labelledby="plan-pix-title"
      className={cn("space-y-3 rounded-lg border border-neutral-200 p-3 sm:p-4", className)}
    >
      <h3 id="plan-pix-title" className="font-medium flex items-center gap-2">
        <QrCode className="w-4 h-4 text-neutral-500" aria-hidden="true" />
        Cobrar por Pix
      </h3>
      <p className="text-sm text-neutral-600">
        Opcional. Você gera o Pix e manda para a empresa.{" "}
        <strong className="font-medium text-[#1d1d1b]">
          O plano só muda quando o pagamento cair.
        </strong>{" "}
        {'Para mudar na hora, sem cobrança, use "Trocar de plano".'}
      </p>

      {charges.isLoading && (
        <p className="text-sm text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin inline mr-2" aria-hidden="true" />
          Carregando o Pix desta empresa…
        </p>
      )}

      {charges.isError && !charges.data && (
        <div className="space-y-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <p>Não foi possível consultar o Pix desta empresa.</p>
          <Button
            variant="outline"
            className={TOUCH}
            disabled={charges.isFetching}
            onClick={() => charges.refetch()}
          >
            Tentar de novo
          </Button>
        </div>
      )}

      {charges.data && (
        <div className="space-y-3" aria-live="polite">
          {paidAheadUntil && !underCourtesy && (live || selected) && (
            <p className="rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900 break-words">
              {paidAheadUpgradePixText(paidAheadUntil)}
            </p>
          )}

          {paidNotApplied && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <p className="font-semibold">Pago depois de cancelado: o plano NÃO foi trocado.</p>
              <p className="mt-1">
                A empresa pagou um Pix que já não valia. Veja em{" "}
                <Link href="/financeiro?aba=planos" className="font-medium underline underline-offset-2">
                  Financeiro › Planos de assinatura
                </Link>
                .
              </p>
            </div>
          )}

          {latest && (
            <div className="space-y-3 rounded-lg bg-neutral-50 p-3">
              <div>
                <p className="text-xs text-neutral-500">
                  {live ? "Pix em aberto" : isCardCharge(latest) ? "Última cobrança no cartão" : "Último Pix"}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium tabular-nums">
                    {planChargePlanLabel(latest.planCode)} · {formatCents(latest.amountInCents)}
                  </span>
                  <Badge variant={planChargeStatus(latest.displayStatus).variant}>
                    {planChargeStatus(latest.displayStatus).label}
                  </Badge>
                  <CardChargeBadge charge={latest} />
                </div>
              </div>

              {!live && <p className="text-sm text-neutral-600 break-words">{chargeStory(latest)}</p>}

              {live && (
                <>
                  {liveValue && <p className="text-xs text-neutral-500">{liveValue.text}</p>}
                  {liveValue?.oldPriceText && (
                    <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                      {liveValue.oldPriceText}
                    </p>
                  )}

                  {qrUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- imagem do QR vem da Woovi (host externo)
                    <img
                      src={qrUrl}
                      alt="QR Code do Pix"
                      width={192}
                      height={192}
                      className="mx-auto h-48 w-48 rounded-md border border-neutral-200 bg-white p-2"
                      onError={() => setBrokenQrOf(live.id)}
                    />
                  ) : (
                    <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                      A imagem do QR Code não veio. Use o código copia e cola ou o link de pagamento.
                    </p>
                  )}

                  {live.brCode && (
                    <div>
                      <p className="text-xs text-neutral-500">Pix copia e cola</p>
                      <p className="mt-1 max-h-24 select-all overflow-y-auto break-all rounded-md border border-neutral-200 bg-white px-2 py-1.5 font-mono text-xs text-neutral-700">
                        {live.brCode}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    {live.brCode && (
                      <Button
                        variant="secondary"
                        className={TOUCH}
                        onClick={() => copyCode(live.brCode as string)}
                      >
                        <Copy className="w-4 h-4" aria-hidden="true" />
                        Copiar código Pix
                      </Button>
                    )}
                    {paymentLink && (
                      <Button asChild variant="outline" className={TOUCH}>
                        <a href={paymentLink} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="w-4 h-4" aria-hidden="true" />
                          Abrir link de pagamento
                        </a>
                      </Button>
                    )}
                  </div>

                  <p className="text-sm text-[#1d1d1b]">
                    {`Pagável até ${at(live.expiresAt)} (horário de Brasília).`}
                  </p>
                  <p className="text-xs text-neutral-500 break-words">
                    {`Pix ${planChargeOrigin(live)}. A empresa também vê este Pix em Financeiro › Plano, no site e no app. Esta tela confere o pagamento sozinha enquanto estiver aberta.`}
                  </p>

                  <Button
                    variant="outline"
                    className={TOUCH}
                    disabled={busy}
                    onClick={() => setConfirmingCancelOf(live.id)}
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                    Cancelar este Pix
                  </Button>
                </>
              )}
            </div>
          )}

          {!live && underCourtesy && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {`Empresa em cortesia até ${formatInstantDate(courtesyUntil as string)}. Encerre a cortesia para cobrar por Pix.`}
            </p>
          )}

          {!live && !underCourtesy && (prices.isLoading || (storePricesMissing && !storePricesFailed)) && (
            <p className="text-sm text-neutral-500">
              <Loader2 className="w-4 h-4 animate-spin inline mr-2" aria-hidden="true" />
              Carregando os planos…
            </p>
          )}

          {!live && !underCourtesy && storePricesFailed && (
            <div className="space-y-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <p>Não foi possível carregar o preço desta empresa. Sem o preço, o Pix não é gerado.</p>
              <Button
                variant="outline"
                className={TOUCH}
                disabled={planPrices?.isFetching}
                onClick={() => planPrices?.refetch()}
              >
                Tentar de novo
              </Button>
            </div>
          )}

          {!live && !underCourtesy && prices.isError && !prices.data && (
            <div className="space-y-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <p>Não foi possível carregar o preço dos planos. Sem o preço, o Pix não é gerado.</p>
              <Button
                variant="outline"
                className={TOUCH}
                disabled={prices.isFetching}
                onClick={() => prices.refetch()}
              >
                Tentar de novo
              </Button>
            </div>
          )}

          {!live && !underCourtesy && prices.data && !selected && (
            <p className="text-sm text-neutral-600">
              Esta empresa já está no plano mais alto. Não há plano acima para cobrar por Pix.
            </p>
          )}

          {!live && !underCourtesy && selected && !storePricesMissing && (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium">Plano a cobrar</p>
                <ChoicePills<PlanCode>
                  aria-label="Plano a cobrar por Pix"
                  className="mt-1"
                  options={options}
                  value={selected.value}
                  disabled={busy}
                  onChange={setChoice}
                />
              </div>
              <p className="text-sm text-neutral-600">{pixPlanValueText(selected)}</p>
              <Button
                className={TOUCH}
                disabled={busy}
                onClick={() => generate.mutate({ storeId, planCode: selected.value })}
              >
                {generate.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <QrCode className="w-4 h-4" aria-hidden="true" />
                )}
                {`${latest?.displayStatus === "EXPIRED" ? "Gerar novo Pix" : "Gerar Pix"} de ${formatCents(selected.priceInCents)}`}
              </Button>
            </div>
          )}

          {earlier.length > 0 && (
            <div>
              <p className="text-sm font-medium">Cobranças anteriores</p>
              <ul className="mt-1 space-y-2 text-sm">
                {earlier.map((charge) => (
                  <li
                    key={charge.id}
                    className="border-b border-neutral-100 pb-2 last:border-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-nums">
                        {planChargePlanLabel(charge.planCode)} · {formatCents(charge.amountInCents)}
                      </span>
                      <Badge variant={planChargeStatus(charge.displayStatus).variant}>
                        {planChargeStatus(charge.displayStatus).label}
                      </Badge>
                      <CardChargeBadge charge={charge} />
                    </div>
                    <p className="text-xs text-neutral-500 break-words">{chargeStory(charge)}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {live && (
        <Dialog
          open={confirmingCancelOf === live.id}
          onOpenChange={(open) => !cancel.isPending && !open && setConfirmingCancelOf(null)}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Cancelar este Pix?</DialogTitle>
              <DialogDescription>
                {`O QR Code e o código deixam de valer e o plano da empresa não muda. Se a empresa estiver com a tela do Pix aberta num app desatualizado, ela pode ver "Plano ativado" por engano. Avise a empresa.`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                disabled={cancel.isPending}
                onClick={() => setConfirmingCancelOf(null)}
              >
                Voltar
              </Button>
              <Button
                variant="destructive"
                disabled={cancel.isPending}
                onClick={() =>
                  cancel.mutate(
                    { storeId, chargeId: live.id },
                    { onSettled: () => setConfirmingCancelOf(null) },
                  )
                }
              >
                {cancel.isPending && <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden="true" />}
                Sim, cancelar o Pix
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
