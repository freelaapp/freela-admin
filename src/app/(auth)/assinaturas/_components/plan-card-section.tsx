"use client";

import { useState } from "react";
import { Copy, CreditCard, ExternalLink, Link2, Loader2, X } from "lucide-react";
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
  isPlanCardMissing,
  useActivePlanPrices,
  usePlanCard,
  usePlanCardMutations,
} from "@/modules/admin/application/use-admin-subscriptions";
import { PLAN_LABEL } from "@/modules/admin/domain/assignable-plans";
import { httpsUrlOrNull, planChargePlanLabel } from "@/modules/admin/domain/plan-charge";
import {
  cardLabel,
  cardLinkOptions,
  planCardActor,
  planCardByActor,
  planCardEventLabel,
  planCardStatus,
  planCardStopReason,
  plainDateBr,
  type CardLinkOption,
} from "@/modules/admin/domain/plan-card";
import type {
  AdminPlanCardEvent,
  AdminPlanCardView,
  PlanCode,
} from "@/modules/admin/infrastructure/subscriptions-api";
import type { StorePlanPricesRead } from "./plan-pix-section";

/** "21/12 às 14:32", sempre em Brasília (não no fuso do navegador). */
const at = (iso: string | null) => formatInstantBrt(iso).replace(" ", " às ");

/** Botão com a área de toque inteira no celular e do tamanho de sempre no computador. */
const TOUCH = "h-11 w-full sm:h-9 sm:w-auto";

/** "Vip · R$ 69,90 por mês · Visa final 1234". */
function cardSummary(card: AdminPlanCardView): string {
  const parts = [`${planChargePlanLabel(card.planCode)} · ${formatCents(card.amountInCents)} por mês`];
  const label = cardLabel(card.brand, card.last4);
  if (label) parts.push(label);
  return parts.join(" · ");
}

/** "Desligado em 21/12 às 14:32 · motivo: a loja pediu · por fulano@…". */
function stopStory(card: AdminPlanCardView): string {
  const parts: string[] = [card.stoppedAt ? `Desligado em ${at(card.stoppedAt)}` : "Desligado"];
  const reason = planCardStopReason(card.stopReason);
  if (reason) parts.push(`motivo: ${reason}`);
  const by = planCardByActor(card.stoppedBy);
  if (by) parts.push(by);
  return parts.join(" · ");
}

/** O que o link faz, conforme o plano escolhido. */
function optionExplanation(option: CardLinkOption, firstChargeDay: string | null): string {
  const price = formatCents(option.priceInCents);
  if (option.kind === "UPGRADE") {
    return `A empresa paga ${price} no cartão na hora. O plano troca para ${PLAN_LABEL[option.value]} quando o pagamento cair. Depois, todo mês no cartão. O link vale 24 horas.`;
  }
  const when = firstChargeDay ? `, em ${firstChargeDay}` : "";
  return `A empresa cadastra o cartão e nada é cobrado agora. A primeira cobrança de ${price} é no fim do ciclo pago${when}. Depois, todo mês. O link vale 24 horas.`;
}

/**
 * Mensalidade no cartão (21/12/2026, cartão 0f9b8f97, 2ª parte).
 *
 * O admin gera um link do Asaas e manda para a empresa. A empresa cadastra o
 * cartão lá e a mensalidade passa a ser cobrada sozinha, todo mês. Plano atual =
 * ligar o cartão (cobra no fim do ciclo); plano mais caro = subir pagando no
 * cartão (cobra na hora).
 *
 * - API sem o recurso (rota que não existe): a seção não aparece.
 * - Chave da API desligada: a seção diz que está indisponível; desligar continua.
 * - Enquanto o link espera o cadastro, ou o Asaas não confirma que parou, a tela
 *   confere sozinha (`usePlanCard`).
 * - Desligar e cancelar o link pedem confirmação.
 */
export function PlanCardSection({
  storeId,
  currentPlan,
  courtesyUntil,
  currentPeriodEnd,
  planPrices,
  className,
}: {
  storeId: string;
  /** Plano de hoje da loja: o link liga o cartão nele ou sobe para um mais caro. */
  currentPlan: { code: PlanCode; monthlyPriceInCents: number };
  /** Loja em cortesia não recebe link: a cortesia tem de ser encerrada antes. */
  courtesyUntil: string | null;
  /** Fim do ciclo pago: dia da primeira cobrança ao ligar no plano atual. */
  currentPeriodEnd: string | null;
  /**
   * Preço desta empresa por plano, como em "Cobrar por Pix": o link sai com ele. Sem a
   * prop, ou com `data: null` (API sem a rota), vale a tabela. Enquanto não chega (ou
   * com erro), não há botão de gerar.
   */
  planPrices?: StorePlanPricesRead;
  className?: string;
}) {
  const card = usePlanCard(storeId);
  const prices = useActivePlanPrices();
  const { link, stop } = usePlanCardMutations(storeId);

  // `null` = segue a primeira opção (o plano atual, se dá para ligar nele).
  const [choice, setChoice] = useState<PlanCode | null>(null);
  // Guardado por cartão: se ele mudar com a confirmação aberta, ela não reabre no seguinte.
  const [confirmingStopOf, setConfirmingStopOf] = useState<string | null>(null);

  // Sem o recurso na API (ou ainda carregando): nada de cartão na tela.
  if (isPlanCardMissing(card.error)) return null;
  if (!card.data && !card.isError) return null;

  const data = card.data;
  const current = data?.current ?? null;
  const pendingLink = current?.status === "PENDING_SETUP";
  const underCourtesy = !!courtesyUntil && new Date(courtesyUntil) > new Date();
  const busy = link.isPending || stop.isPending;

  const storePricesMissing = !!planPrices && planPrices.data === undefined;
  const storePricesFailed = storePricesMissing && planPrices?.isError === true;
  const catalogFailed = prices.isError && !prices.data;
  const pricesFailed = catalogFailed || storePricesFailed;
  const pricesLoading = !pricesFailed && (prices.isLoading || storePricesMissing);

  const options = storePricesMissing
    ? []
    : cardLinkOptions(
        prices.data,
        currentPlan,
        current?.status === "ACTIVE" ? current.planCode : null,
        planPrices?.data?.prices,
        data?.fee,
      );
  const selected = options.find((option) => option.value === choice) ?? options[0] ?? null;
  const firstChargeDay = currentPeriodEnd ? formatInstantDate(currentPeriodEnd) : null;
  const canGenerate = !!data?.available && !pendingLink;

  const linkUrl = pendingLink ? httpsUrlOrNull(current.checkoutUrl) : null;

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o link e copie à mão.");
    }
  };

  return (
    <section
      aria-labelledby="plan-card-title"
      className={cn("space-y-3 rounded-lg border border-neutral-200 p-3 sm:p-4", className)}
    >
      <h3 id="plan-card-title" className="font-medium flex items-center gap-2">
        <CreditCard className="w-4 h-4 text-neutral-500" aria-hidden="true" />
        Mensalidade no cartão
      </h3>
      <p className="text-sm text-neutral-600">
        A empresa cadastra o cartão num link do Asaas. A mensalidade é cobrada sozinha, todo mês.
        Se o cartão falhar, a empresa volta ao Pix.
      </p>

      {card.isError && !data && (
        <div className="space-y-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <p>Não foi possível consultar o cartão desta empresa.</p>
          <Button
            variant="outline"
            className={TOUCH}
            disabled={card.isFetching}
            onClick={() => card.refetch()}
          >
            Tentar de novo
          </Button>
        </div>
      )}

      {data && (
        <div className="space-y-3" aria-live="polite">
          {!data.available && (
            <p className="rounded-md bg-neutral-50 px-3 py-2 text-sm text-neutral-600">
              Indisponível por enquanto. O pagamento no cartão ainda não foi ligado.
            </p>
          )}

          {current ? (
            <CurrentCard
              card={current}
              nextChargeAt={data.nextChargeAt}
              linkUrl={linkUrl}
              busy={busy}
              onCopy={copyLink}
              onAskStop={() => setConfirmingStopOf(current.id)}
            />
          ) : (
            data.available && (
              <p className="text-sm text-neutral-600">Esta empresa não tem cartão ligado.</p>
            )
          )}

          {canGenerate && underCourtesy && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {`Empresa em cortesia até ${formatInstantDate(courtesyUntil as string)}. Encerre a cortesia para gerar o link do cartão.`}
            </p>
          )}

          {canGenerate && !underCourtesy && pricesLoading && (
            <p className="text-sm text-neutral-500">
              <Loader2 className="w-4 h-4 animate-spin inline mr-2" aria-hidden="true" />
              Carregando os planos…
            </p>
          )}

          {canGenerate && !underCourtesy && pricesFailed && (
            <div className="space-y-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <p>Não foi possível carregar o preço dos planos. Sem o preço, o link não é gerado.</p>
              <Button
                variant="outline"
                className={TOUCH}
                disabled={prices.isFetching || !!planPrices?.isFetching}
                onClick={() => {
                  if (catalogFailed) prices.refetch();
                  if (storePricesFailed) planPrices?.refetch();
                }}
              >
                Tentar de novo
              </Button>
            </div>
          )}

          {canGenerate && !underCourtesy && selected && (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium">Plano do link</p>
                <ChoicePills<PlanCode>
                  aria-label="Plano do link do cartão"
                  className="mt-1"
                  options={options}
                  value={selected.value}
                  disabled={busy}
                  onChange={setChoice}
                />
              </div>
              <p className="text-sm text-neutral-600">{optionExplanation(selected, firstChargeDay)}</p>
              {data.fee && (
                <p className="text-sm text-neutral-600">
                  O valor já inclui a taxa do cartão, paga pela empresa. No Pix não há essa taxa.
                </p>
              )}
              <Button
                className={TOUCH}
                disabled={busy}
                onClick={() => link.mutate({ storeId, planCode: selected.value })}
              >
                {link.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Link2 className="w-4 h-4" aria-hidden="true" />
                )}
                Gerar link do cartão
              </Button>
            </div>
          )}

          {(data.events.length > 0 || data.history.length > 0) && (
            <details className="rounded-md border border-neutral-100 px-3 py-2 text-sm">
              <summary className="cursor-pointer select-none font-medium">
                {`Últimos eventos (${data.events.length})`}
              </summary>
              {data.events.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {data.events.map((event, index) => (
                    <EventLine key={`${event.at}-${event.kind}-${index}`} event={event} />
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-neutral-500">Nenhum evento ainda.</p>
              )}
              {data.history.length > 0 && (
                <div className="mt-3">
                  <p className="font-medium">Cartões anteriores</p>
                  <ul className="mt-1 space-y-2">
                    {data.history.map((old) => (
                      <li key={old.id} className="border-b border-neutral-100 pb-2 last:border-0 last:pb-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="tabular-nums">{cardSummary(old)}</span>
                          <Badge variant={planCardStatus(old.status).variant}>
                            {planCardStatus(old.status).label}
                          </Badge>
                        </div>
                        {old.stoppedAt && (
                          <p className="text-xs text-neutral-500 break-words">{stopStory(old)}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </details>
          )}
        </div>
      )}

      {current && (current.status === "ACTIVE" || pendingLink) && (
        <Dialog
          open={confirmingStopOf === current.id}
          onOpenChange={(open) => !stop.isPending && !open && setConfirmingStopOf(null)}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{pendingLink ? "Cancelar o link do cartão?" : "Desligar o cartão?"}</DialogTitle>
              <DialogDescription>
                {pendingLink
                  ? "O link deixa de valer. Nada foi cobrado. Dá para gerar outro depois."
                  : "A cobrança no cartão para. O plano não muda. A próxima mensalidade será por Pix. A empresa pode ligar de novo depois."}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                disabled={stop.isPending}
                onClick={() => setConfirmingStopOf(null)}
              >
                Voltar
              </Button>
              <Button
                variant="destructive"
                disabled={stop.isPending}
                onClick={() =>
                  stop.mutate(
                    { storeId, linkOnly: pendingLink },
                    { onSettled: () => setConfirmingStopOf(null) },
                  )
                }
              >
                {stop.isPending && <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden="true" />}
                {pendingLink ? "Sim, cancelar o link" : "Sim, desligar o cartão"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

/** O cartão de agora: situação, o que cobra e o que dá para fazer. */
function CurrentCard({
  card,
  nextChargeAt,
  linkUrl,
  busy,
  onCopy,
  onAskStop,
}: {
  card: AdminPlanCardView;
  nextChargeAt: string | null;
  /** O link do Asaas, só `https`, enquanto espera o cadastro. */
  linkUrl: string | null;
  busy: boolean;
  onCopy: (url: string) => void;
  onAskStop: () => void;
}) {
  const status = planCardStatus(card.status);
  const firstChargeDay = plainDateBr(card.firstChargeOn);
  const origin = card.createdBy ? `Link gerado por ${card.createdBy}.` : "Link aberto pela empresa, no site.";

  return (
    <div className="space-y-3 rounded-lg bg-neutral-50 p-3">
      <div>
        <p className="text-xs text-neutral-500">Cartão desta empresa</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium tabular-nums break-words">{cardSummary(card)}</span>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
      </div>

      {card.status === "ACTIVE" && (
        <>
          {nextChargeAt && (
            <p className="text-sm text-[#1d1d1b]">
              {`Próxima cobrança: ${formatInstantDate(nextChargeAt)}, ${formatCents(card.amountInCents)}.`}
            </p>
          )}
          <p className="text-xs text-neutral-500 break-words">
            {card.linkedAt ? `Ligado em ${at(card.linkedAt)}.` : "Ligado."}
            {card.asaasSubscriptionId ? ` Assinatura no Asaas: ${card.asaasSubscriptionId}.` : ""}
          </p>
          <Button variant="outline" className={TOUCH} disabled={busy} onClick={onAskStop}>
            <X className="w-4 h-4" aria-hidden="true" />
            Desligar o cartão
          </Button>
        </>
      )}

      {card.status === "PENDING_SETUP" && (
        <>
          <p className="text-sm text-neutral-600">
            {card.purpose === "UPGRADE"
              ? `Troca para ${planChargePlanLabel(card.planCode)}: cobra ${formatCents(card.amountInCents)} na hora, quando a empresa cadastrar o cartão.`
              : `Nada é cobrado agora.${firstChargeDay ? ` Primeira cobrança em ${firstChargeDay}.` : ""}`}
          </p>
          {linkUrl ? (
            <>
              <div>
                <p className="text-xs text-neutral-500">Link para a empresa</p>
                <p className="mt-1 select-all break-all rounded-md border border-neutral-200 bg-white px-2 py-1.5 font-mono text-xs text-neutral-700">
                  {linkUrl}
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button variant="secondary" className={TOUCH} onClick={() => onCopy(linkUrl)}>
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  Copiar link
                </Button>
                <Button asChild variant="outline" className={TOUCH}>
                  <a href={linkUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    Abrir link
                  </a>
                </Button>
              </div>
            </>
          ) : (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              O link não veio. Cancele e gere outro.
            </p>
          )}
          {card.checkoutExpiresAt && (
            <p className="text-sm text-[#1d1d1b]">
              {`Vale até ${at(card.checkoutExpiresAt)} (horário de Brasília).`}
            </p>
          )}
          <p className="text-xs text-neutral-500 break-words">
            {`${origin} Esta tela confere o cadastro sozinha enquanto estiver aberta.`}
          </p>
          <Button variant="outline" className={TOUCH} disabled={busy} onClick={onAskStop}>
            <X className="w-4 h-4" aria-hidden="true" />
            Cancelar o link
          </Button>
        </>
      )}

      {card.status === "STOPPING" && (
        <div className="space-y-1 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <p>Pedimos ao Asaas para parar de cobrar. Ele ainda não confirmou. O sistema tenta de novo sozinho.</p>
          {card.stopAttempts > 0 && <p>{`Tentativas até agora: ${card.stopAttempts}.`}</p>}
          {planCardStopReason(card.stopReason) && (
            <p>{`Motivo: ${planCardStopReason(card.stopReason)}.`}</p>
          )}
          {card.asaasSubscriptionId && (
            <p className="break-all">
              {`Se não parar, apague à mão no painel do Asaas a assinatura ${card.asaasSubscriptionId}.`}
            </p>
          )}
        </div>
      )}

      {card.status === "STOPPED" && (
        <p className="text-sm text-neutral-600 break-words">{`${stopStory(card)}. A mensalidade é por Pix.`}</p>
      )}

      {card.status === "EXPIRED" && (
        <p className="text-sm text-neutral-600">O link venceu sem cadastro. Nada foi cobrado.</p>
      )}
    </div>
  );
}

/** Uma linha da trilha: o que foi, a nota da API, quando e quem. */
function EventLine({ event }: { event: AdminPlanCardEvent }) {
  const actor = planCardActor(event.actor);
  return (
    <li className="border-b border-neutral-100 pb-2 last:border-0 last:pb-0">
      <p className="font-medium">{planCardEventLabel(event.kind)}</p>
      {event.note && <p className="text-neutral-600 break-words">{event.note}</p>}
      <p className="text-xs text-neutral-500 break-words">
        {at(event.at)}
        {actor ? ` · ${actor}` : ""}
        {event.asaasEvent ? ` · ${event.asaasEvent}` : ""}
      </p>
    </li>
  );
}
