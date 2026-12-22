"use client";

import { useId, useState } from "react";
import { Copy, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RenewalDocumentsPanel, SendDocumentsDialog } from "./renewal-documents";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { formatInstantBrt } from "@/modules/admin/application/invoice-presentation";
import {
  useRenewalCharge,
  useRenewalChargeMutations,
  useRenewalDocuments,
  useSendRenewalDocuments,
} from "@/modules/admin/application/use-admin-subscriptions";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  httpsUrlOrNull,
  isCardCharge,
  planChargeCancelledBy,
  planChargeCardLabel,
  planChargePlanLabel,
  planChargeStatus,
} from "@/modules/admin/domain/plan-charge";
import {
  brtDayLabel,
  isoDayLabel,
  oldPriceLine,
  planPriceAdminLabel,
  renewalChargeErrorMessage,
  renewalPeriodLabel,
  validUntilLabel,
} from "@/modules/admin/domain/plan-price";
import type {
  AdminRenewalCharge,
  RenewalPreview,
} from "@/modules/admin/infrastructure/subscriptions-api";

/** Botão com a área de toque inteira no celular e do tamanho de sempre no computador. */
const TOUCH = "h-11 w-full sm:h-9 sm:w-auto";
/** O mesmo, para texto longo (com valor): quebra a linha em vez de vazar da tela. */
const TOUCH_WRAP = "h-auto min-h-11 w-full whitespace-normal py-2 text-center sm:min-h-9 sm:w-auto";

/** Texto da recusa `RENEWAL_IN_GRACE` (seção 6.2 do desenho). */
const RENEWAL_IN_GRACE_TEXT =
  "O ciclo já acabou e a empresa está na tolerância. O Pix da renovação não pode ser trocado agora: ela paga o que já tem.";

/** Título do bloco "Cobrar por Pix" (troca de plano), para o link "Ver o Pix de troca". */
const UPGRADE_PIX_TITLE_ID = "plan-pix-title";

/** "gerado por fulano@…" ou, sem admin, a rodada automática do D-3. */
const renewalOrigin = (charge: Pick<AdminRenewalCharge, "createdByAdminEmail">) =>
  charge.createdByAdminEmail
    ? `gerado por ${charge.createdByAdminEmail}`
    : "gerado pela rodada automática";

/** "Cobra o próximo ciclo do plano Premium: de 20/01/2027 a 19/02/2027. Valor: …" */
function previewText(preview: RenewalPreview): string {
  const plan = preview.planName?.trim() || planChargePlanLabel(preview.planCode);
  const value = planPriceAdminLabel({
    amountInCents: preview.amountInCents,
    catalogPriceInCents: preview.catalogPriceInCents,
  });
  return `Cobra o próximo ciclo do plano ${plan}: de ${isoDayLabel(preview.coversFromDate)} a ${isoDayLabel(preview.coversUntilDate)}. Valor: ${value}. O ciclo de agora não muda: pagar antes só soma um mês no fim. O Pix vale até ${validUntilLabel(preview.expiresAt)}.`;
}

/**
 * Linha de baixo de cada cobrança da lista das últimas renovações. A cancelada
 * diz quando e por quê ("porque o ciclo ou o plano da empresa mudou", R14).
 */
function recentRenewalLine(charge: AdminRenewalCharge): string {
  const base = `${planChargePlanLabel(charge.planCode)} · paga ${renewalPeriodLabel(charge)} · ${renewalOrigin(charge)}`;
  if (charge.displayStatus !== "CANCELLED") return base;
  const by = planChargeCancelledBy(charge.cancelledByAdminEmail);
  const when = charge.cancelledAt ? ` em ${formatInstantBrt(charge.cancelledAt).replace(" ", " às ")}` : "";
  return `${base} · cancelado${when}${by ? ` ${by}` : ""}`;
}

type Confirming = { chargeId: string; stale: boolean };

/**
 * Renovar o plano atual por Pix (21/12/2026).
 *
 * O admin gera o Pix do PRÓXIMO ciclo do plano que a empresa já tem e manda o
 * código para ela. O ciclo de agora não muda: pagar antes só soma um mês no fim.
 * O valor é o que a API decide (preço combinado da loja, senão a tabela); o
 * painel nunca manda valor. Com a chave dos documentos ligada na API, a empresa
 * recebe a cobrança em PDF e a nota fiscal; sem ela, nenhum aviso sai.
 *
 * - "Gerar de novo" (Pix com valor antigo ou de um ciclo que mudou) pede
 *   confirmação: o código antigo para de valer na Woovi.
 * - Não há "Cancelar" aqui de propósito: cancelar depois do fim do ciclo
 *   derrubaria a loja para o Grátis na virada.
 * - API sem a rota (404): o bloco some.
 *
 * Desenho: docs_roadmap/2026-12-21-lote-dia/08-preco-combinado.md, 8.1.3 e 6.
 */
export function RenewalPixBlock({
  storeId,
  currentPeriodEnd,
  courtesyNote,
  className,
}: {
  storeId: string;
  /** Fim do ciclo de agora (para dizer onde o ciclo termina e se já está na tolerância). */
  currentPeriodEnd: string | null;
  /**
   * Loja em cortesia: o que acontece quando ela acaba ("volta ao Grátis se ninguém
   * gerar este Pix"). Aparece junto da recusa `UNDER_COURTESY`. Quem calcula é a
   * página (`courtesyEndNotice`), que sabe o plano e as datas.
   */
  courtesyNote?: string | null;
  className?: string;
}) {
  const query = useRenewalCharge(storeId);
  const { generate } = useRenewalChargeMutations({ inlineErrors: true });
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  // Imagem do QR que não carregou, por cobrança: fica só o copia e cola.
  const [brokenQrOf, setBrokenQrOf] = useState<string | null>(null);
  const ids = useId();
  // Cobrança em PDF e nota fiscal (chave da API). Desligada, sem a rota ou com erro: só o Pix.
  const documentsQuery = useRenewalDocuments(storeId);
  const sendDocuments = useSendRenewalDocuments();
  const [confirmingSend, setConfirmingSend] = useState<"generate" | "live" | null>(null);

  // API anterior a esta entrega (404): nada aparece.
  if (query.data === null) return null;

  const view = query.data;
  const live = view?.live ?? null;
  const blocked = view?.blocked ?? null;
  const preview = view?.preview ?? null;
  const recent = view?.recent ?? [];
  const documents = documentsQuery.data?.enabled ? documentsQuery.data : null;
  const busy = generate.isPending || sendDocuments.isPending;

  /** Um clique só: gera o Pix (quando falta) e manda a cobrança e a nota. */
  const confirmSend = async () => {
    try {
      const chargeId =
        confirmingSend === "live" ? live?.id : (
              await generate.mutateAsync({
                storeId,
                expectedAmountInCents: preview?.amountInCents,
              })
            ).charge.id;
      if (chargeId) await sendDocuments.mutateAsync({ storeId, chargeId });
    } catch {
      // O erro de cada passo aparece no próprio bloco.
    } finally {
      setConfirmingSend(null);
    }
  };

  // Na tolerância (o ciclo já acabou), o Pix do ciclo de agora não é trocado.
  const cycleEnd = currentPeriodEnd ?? live?.coversPeriodStart ?? null;
  const inGrace = !!cycleEnd && new Date(cycleEnd).getTime() <= Date.now();

  const qrUrl = live && brokenQrOf !== live.id ? httpsUrlOrNull(live.qrCodeImage) : null;
  const paymentLink = live ? httpsUrlOrNull(live.paymentLinkUrl) : null;
  const payable = !!live && live.displayStatus === "AWAITING_PAYMENT";

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Código Pix copiado.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o código e copie à mão.");
    }
  };

  const showUpgradePix = () =>
    document
      .getElementById(UPGRADE_PIX_TITLE_ID)
      ?.scrollIntoView?.({ behavior: "smooth", block: "center" });

  const errorText = generate.isError ? renewalChargeErrorMessage(apiErrorOf(generate.error)) : null;
  // "Tentar de novo" repete o último pedido (gerar ou gerar de novo).
  const lastRequest = generate.variables;

  return (
    <section
      aria-labelledby={`${ids}-title`}
      className={cn("space-y-3 rounded-lg border border-neutral-200 p-3 sm:p-4", className)}
    >
      <h3 id={`${ids}-title`} className="font-medium flex items-center gap-2">
        <RefreshCw className="w-4 h-4 text-neutral-500" aria-hidden="true" />
        Renovar o plano atual por Pix
      </h3>

      {query.isLoading && (
        <p className="text-sm text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin inline mr-2" aria-hidden="true" />
          Carregando a renovação…
        </p>
      )}

      {query.isError && !view && (
        <div className="space-y-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <p>Não deu para consultar a renovação desta empresa.</p>
          <Button
            variant="outline"
            className={TOUCH}
            disabled={query.isFetching}
            onClick={() => query.refetch()}
          >
            Tentar de novo
          </Button>
        </div>
      )}

      {view && (
        <div className="space-y-3" aria-live="polite">
          {errorText && lastRequest && (
            <div
              role="alert"
              className="space-y-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              <p className="break-words">{errorText}</p>
              <Button
                variant="outline"
                className={TOUCH}
                disabled={busy}
                onClick={() => generate.mutate(lastRequest)}
              >
                Tentar de novo
              </Button>
            </div>
          )}

          {/* Pix em aberto numa empresa com cartão: o texto da API vem antes do Pix. (Sem
              código, o quadro de baixo já mostra esse texto.) */}
          {live && live.brCode && blocked?.code === "CARD_ACTIVE" && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 break-words">
              {blocked.message}
            </p>
          )}

          {live?.stale && (
            <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="break-words">
                {!live.brCode && blocked ? (
                  // Do ciclo certo, só sem código Pix: o texto é o da API.
                  blocked.message
                ) : (
                  <>
                    {`Pix da renovação de um ciclo que mudou: ${formatCents(live.amountInCents)} · pagaria ${renewalPeriodLabel(live)}.`}
                    {currentPeriodEnd
                      ? ` O ciclo da empresa agora termina em ${brtDayLabel(currentPeriodEnd)}.`
                      : ""}
                    {" Este Pix não vale mais para a renovação."}
                  </>
                )}
              </p>
              <Button
                className={TOUCH}
                disabled={busy}
                onClick={() => setConfirming({ chargeId: live.id, stale: true })}
              >
                Gerar de novo
              </Button>
            </div>
          )}

          {live && !live.stale && (
            <div className="space-y-3 rounded-lg bg-neutral-50 p-3">
              <p className="text-sm text-[#1d1d1b] tabular-nums break-words">
                {`Pix da renovação em aberto: ${formatCents(live.amountInCents)} · paga ${renewalPeriodLabel(live)} · vale até ${validUntilLabel(live.expiresAt)} · ${renewalOrigin(live)}`}
              </p>
              {!payable && (
                <Badge variant={planChargeStatus(live.displayStatus).variant}>
                  {planChargeStatus(live.displayStatus).label}
                </Badge>
              )}

              {live.priceChanged && live.currentPriceInCents !== null && (
                <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <p>{oldPriceLine(live.amountInCents, live.currentPriceInCents)}</p>
                  {inGrace ? (
                    <p>{RENEWAL_IN_GRACE_TEXT}</p>
                  ) : (
                    <Button
                      className={TOUCH_WRAP}
                      disabled={busy}
                      onClick={() => setConfirming({ chargeId: live.id, stale: false })}
                    >
                      {`Gerar de novo com ${formatCents(live.currentPriceInCents)}`}
                    </Button>
                  )}
                </div>
              )}

              {payable &&
                (qrUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- imagem do QR vem da Woovi (host externo)
                  <img
                    src={qrUrl}
                    alt="QR Code do Pix da renovação"
                    width={192}
                    height={192}
                    className="mx-auto h-48 w-48 rounded-md border border-neutral-200 bg-white p-2"
                    onError={() => setBrokenQrOf(live.id)}
                  />
                ) : (
                  <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    A imagem do QR Code não veio. Use o código copia e cola ou o link de pagamento.
                  </p>
                ))}

              {payable && live.brCode && (
                <div>
                  <p className="text-xs text-neutral-500">Pix copia e cola</p>
                  <p className="mt-1 max-h-24 select-all overflow-y-auto break-all rounded-md border border-neutral-200 bg-white px-2 py-1.5 font-mono text-xs text-neutral-700">
                    {live.brCode}
                  </p>
                </div>
              )}

              {payable && (live.brCode || paymentLink) && (
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  {live.brCode && (
                    <Button
                      variant="secondary"
                      className={TOUCH}
                      onClick={() => copyCode(live.brCode as string)}
                    >
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      Copiar código
                    </Button>
                  )}
                  {paymentLink && (
                    <Button asChild variant="outline" className={TOUCH}>
                      <a href={paymentLink} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="w-4 h-4" aria-hidden="true" />
                        Abrir link
                      </a>
                    </Button>
                  )}
                </div>
              )}

              {payable && documents && live.brCode && !live.priceChanged && (
                <RenewalDocumentsPanel
                  chargeId={live.id}
                  documents={documents}
                  send={sendDocuments}
                  busy={busy}
                  onSend={() => setConfirmingSend("live")}
                />
              )}

              {payable && (
                <p className="text-xs text-neutral-500 break-words">
                  A empresa também vê este Pix em Financeiro › Plano, no site e no app. Esta tela
                  confere o pagamento sozinha enquanto estiver aberta.
                </p>
              )}
            </div>
          )}

          {!live && blocked?.code === "NEXT_CYCLE_ALREADY_PAID" && (
            <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800 break-words">
              {blocked.message}
            </p>
          )}

          {!live && blocked && blocked.code === "UPGRADE_OPEN" && (
            <div className="space-y-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <p className="break-words">{blocked.message}</p>
              <Button variant="outline" className={TOUCH} onClick={showUpgradePix}>
                Ver o Pix de troca
              </Button>
            </div>
          )}

          {!live &&
            blocked &&
            blocked.code !== "NEXT_CYCLE_ALREADY_PAID" &&
            blocked.code !== "UPGRADE_OPEN" && (
              <div className="space-y-2">
                <div className="space-y-1 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  <p className="break-words">{blocked.message}</p>
                  {blocked.code === "UNDER_COURTESY" && courtesyNote && (
                    <p className="break-words font-medium">{courtesyNote}</p>
                  )}
                </div>
                <Button className={TOUCH_WRAP} disabled>
                  Gerar Pix para renovar o plano atual
                </Button>
              </div>
            )}

          {!live && !blocked && preview && (
            <div className="space-y-3">
              <p className="text-sm text-neutral-600 break-words">{previewText(preview)}</p>
              <Button
                className={TOUCH_WRAP}
                disabled={busy}
                onClick={() =>
                  documents ? setConfirmingSend("generate") : generate.mutate({ storeId })
                }
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {`Gerar Pix para renovar o plano atual (${formatCents(preview.amountInCents)})`}
              </Button>
            </div>
          )}

          {recent.length > 0 && (
            <details className="text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium sm:min-h-0 sm:py-1">
                {recent.some(isCardCharge)
                  ? "Ver as últimas cobranças da renovação"
                  : "Ver os últimos Pix da renovação"}
              </summary>
              <ul className="mt-1 space-y-2">
                {recent.map((charge) => (
                  <li
                    key={charge.id}
                    className="border-b border-neutral-100 pb-2 last:border-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-nums">{formatCents(charge.amountInCents)}</span>
                      <Badge variant={planChargeStatus(charge.displayStatus).variant}>
                        {planChargeStatus(charge.displayStatus).label}
                      </Badge>
                      {isCardCharge(charge) && (
                        <Badge variant="outline">{planChargeCardLabel(charge)}</Badge>
                      )}
                    </div>
                    <p className="text-xs text-neutral-500 break-words">
                      {recentRenewalLine(charge)}
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {documents && confirmingSend && (
        <SendDocumentsDialog
          generating={confirmingSend === "generate"}
          amountInCents={
            (confirmingSend === "live" ? live?.amountInCents : preview?.amountInCents) ?? 0
          }
          documents={documents}
          note={
            confirmingSend === "live" && documents.chargeId === live?.id ? documents.nfse : null
          }
          busy={busy}
          onClose={() => setConfirmingSend(null)}
          onConfirm={confirmSend}
          onOnlyPix={() =>
            generate.mutate({ storeId }, { onSettled: () => setConfirmingSend(null) })
          }
        />
      )}

      {/* ── Confirmar "Gerar de novo" ─────────────────────────── */}
      <Dialog
        open={!!confirming && !!live && confirming.chargeId === live.id}
        onOpenChange={(open) => !busy && !open && setConfirming(null)}
      >
        {confirming && live && (
          <DialogContent
            role="dialog"
            aria-labelledby={`${ids}-confirm-title`}
            className="max-h-[88vh] overflow-y-auto"
          >
            <DialogHeader>
              <DialogTitle id={`${ids}-confirm-title`}>
                {confirming.stale || live.currentPriceInCents === null
                  ? "Gerar de novo?"
                  : `Gerar de novo com ${formatCents(live.currentPriceInCents)}?`}
              </DialogTitle>
              <DialogDescription>
                {confirming.stale
                  ? "O Pix antigo será cancelado na Woovi e sai um novo para o ciclo certo."
                  : `O Pix de ${formatCents(live.amountInCents)} será cancelado na Woovi. Se a empresa já tiver o código antigo, ele para de funcionar. Gerar de novo?`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                className={TOUCH}
                disabled={busy}
                onClick={() => setConfirming(null)}
              >
                Voltar
              </Button>
              <Button
                className={TOUCH}
                disabled={busy}
                onClick={() =>
                  generate.mutate(
                    { storeId, regenerate: true },
                    { onSettled: () => setConfirming(null) },
                  )
                }
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                Cancelar o antigo e gerar
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
