"use client";

import { useId, useState } from "react";
import { AlertTriangle, Loader2, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  useActivePlanPrices,
  useLiveCardStatus,
  usePlanChargeMutations,
  usePlanPriceMutations,
  usePlanPrices,
  useRenewalChargeMutations,
} from "@/modules/admin/application/use-admin-subscriptions";
import { PLAN_LABEL } from "@/modules/admin/domain/assignable-plans";
import { pixPlanOptions } from "@/modules/admin/domain/plan-charge";
import {
  PLAN_PRICE_REASON_MAX,
  brtDayLabel,
  centsToPriceInput,
  hasStorePrice,
  isPlanPriceReasonOk,
  isRenewalCharge,
  oldAppsWarning,
  oldPriceCardText,
  oldPriceChargeText,
  parsePlanPriceInput,
  planPriceCardNow,
  planPriceDeltaText,
  planPriceInputError,
  planPriceName,
  planPriceRowText,
} from "@/modules/admin/domain/plan-price";
import type {
  PlanCode,
  PlanPriceCard,
  PlanPriceChangeResult,
  StoreOpenCharge,
  StorePlanPrice,
} from "@/modules/admin/infrastructure/subscriptions-api";

/** Botão com a área de toque inteira no celular e do tamanho de sempre no computador. */
const TOUCH = "h-11 w-full sm:h-9 sm:w-auto";
/** O mesmo, para texto longo (com valor): quebra a linha em vez de vazar da tela. */
const TOUCH_WRAP = "h-auto min-h-11 w-full whitespace-normal py-2 text-center sm:min-h-9 sm:w-auto";
const TEXTAREA =
  "mt-1 w-full resize-none rounded-md border border-[#e5e5e5] bg-white px-3 py-2 text-base text-[#1d1d1b] placeholder:text-[#a3a3a3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eca826] sm:text-sm";

/** Texto da recusa `RENEWAL_IN_GRACE` (seção 6.2 do desenho): na tolerância, o Pix não é trocado. */
const RENEWAL_IN_GRACE_TEXT =
  "O ciclo já acabou e a empresa está na tolerância. O Pix da renovação não pode ser trocado agora: ela paga o que já tem.";

const isPlanCode = (code: string): code is PlanCode =>
  Object.prototype.hasOwnProperty.call(PLAN_LABEL, code);

/** "Combinado por x@… em 21/12/2026". */
function combinedByText(price: StorePlanPrice): string | null {
  const by = price.updatedByAdminEmail ? ` por ${price.updatedByAdminEmail}` : "";
  const when = price.updatedAt ? ` em ${brtDayLabel(price.updatedAt)}` : "";
  return by || when ? `Combinado${by}${when}` : null;
}

type Confirming = { charge: StoreOpenCharge; action: "regenerate" | "cancel" };

/**
 * Preço combinado (21/12/2026, pedido do Diego para o Coco Bambu JK).
 *
 * Valor próprio desta empresa para um plano pago. A API passa a cobrar esse
 * valor em todo Pix gerado daqui para frente (renovação, troca de plano e o Pix
 * que a empresa gera). Subir ou descer de plano continua pela tabela de planos.
 *
 * - Pix já gerado não muda sozinho: a seção mostra os Pix em aberto com o valor
 *   antigo e oferece "Gerar de novo" (com confirmação, porque o código antigo
 *   para de valer) ou "Deixar como está".
 * - O cartão também não muda sozinho: se a API diz que a empresa tem cartão (ou link
 *   do cartão) com outro valor, a seção avisa depois de salvar.
 * - API sem a rota (404): a seção some, sem erro.
 *
 * Desenho: docs_roadmap/2026-12-21-lote-dia/08-preco-combinado.md, 8.1.2.
 */
export function PlanPriceSection({
  storeId,
  currentPlan,
  courtesyUntil,
  className,
}: {
  storeId: string;
  /** Plano de hoje, pela tabela de planos: decide se o Pix de troca dá para gerar de novo (só subida). */
  currentPlan: { code: PlanCode; monthlyPriceInCents: number };
  /** Em cortesia o painel não gera Pix de troca: o Pix velho da empresa só pode ser cancelado. */
  courtesyUntil: string | null;
  className?: string;
}) {
  const query = usePlanPrices(storeId);
  const catalog = useActivePlanPrices();
  const { save, remove } = usePlanPriceMutations(storeId);
  const renewal = useRenewalChargeMutations();
  const upgrade = usePlanChargeMutations(storeId);

  // Plano com o formulário aberto ("Combinar preço" ou "Trocar").
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<StorePlanPrice | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  // Pix com valor antigo que o admin decidiu deixar como está (só nesta tela).
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  // Cartão que a API devolveu ao salvar ou tirar o preço, por plano (só nesta tela).
  const [savedCards, setSavedCards] = useState<Record<string, PlanPriceCard | null>>({});
  const { current: currentCard } = useLiveCardStatus(storeId);
  const ids = useId();

  // API anterior a esta entrega (404): nada aparece.
  if (query.data === null) return null;

  const prices = query.data?.prices ?? [];
  const oldCharges = (query.data?.openCharges ?? []).filter(
    (charge) => charge.priceChanged && !dismissed.has(charge.id),
  );
  const busy =
    save.isPending ||
    remove.isPending ||
    renewal.generate.isPending ||
    upgrade.generate.isPending ||
    upgrade.cancel.isPending;

  const underCourtesy = !!courtesyUntil && new Date(courtesyUntil) > new Date();
  // O painel só gera Pix de troca para SUBIR (pela tabela) e fora da cortesia.
  // Sem a tabela carregada, deixa tentar: a API recusa com o texto certo.
  const upgradeTargets = catalog.data
    ? new Set(pixPlanOptions(catalog.data, currentPlan.monthlyPriceInCents).map((o) => o.value))
    : null;
  const canRegenerateUpgrade = (planCode: string) =>
    isPlanCode(planCode) && !underCourtesy && (upgradeTargets ? upgradeTargets.has(planCode) : true);

  const confirm = () => {
    if (!confirming) return;
    const { charge, action } = confirming;
    const done = { onSettled: () => setConfirming(null) };
    if (action === "cancel") {
      upgrade.cancel.mutate({ storeId, chargeId: charge.id }, done);
    } else if (isRenewalCharge(charge)) {
      renewal.generate.mutate({ storeId, regenerate: true }, done);
    } else if (isPlanCode(charge.planCode)) {
      // Pix de troca: o painel gera outro do mesmo plano; a API cancela o antigo
      // (seja de quem for) e cobra o valor de agora.
      upgrade.generate.mutate({ storeId, planCode: charge.planCode }, done);
    }
  };

  const keepCard = ({ price, card }: PlanPriceChangeResult) =>
    setSavedCards((old) => ({ ...old, [price.planCode]: card ?? null }));
  const cardNotices = prices.flatMap((price) => {
    const saved = savedCards[price.planCode];
    const card = saved ? planPriceCardNow(saved, price.planCode, currentCard) : null;
    const text = oldPriceCardText(card, price.chargedPriceInCents);
    return text ? [{ planCode: price.planCode, text }] : [];
  });

  const removeName = removing ? planPriceName(removing) : "";

  return (
    <section
      aria-labelledby={`${ids}-title`}
      className={cn("space-y-3 border-t border-neutral-200 pt-5", className)}
    >
      <h3 id={`${ids}-title`} className="font-medium flex items-center gap-2">
        <Tag className="w-4 h-4 text-neutral-500" aria-hidden="true" />
        Preço combinado
      </h3>
      <p className="text-sm text-neutral-600">
        Valor próprio desta empresa para um plano pago. Vale para todo Pix gerado daqui para frente:
        renovação, troca de plano e o Pix que a empresa gera. Subir ou descer de plano continua pela
        tabela de planos.
      </p>

      {query.isLoading && (
        <p className="text-sm text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin inline mr-2" aria-hidden="true" />
          Carregando os preços…
        </p>
      )}

      {query.isError && !query.data && (
        <div className="space-y-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <p>Não deu para carregar os preços. Tente de novo.</p>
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

      {query.data && (
        <div className="space-y-3" aria-live="polite">
          {prices.length === 0 ? (
            <p className="text-sm text-neutral-500">Nenhum plano pago à venda agora.</p>
          ) : (
            <ul className="space-y-3">
              {prices.map((price) => {
                const withPrice = hasStorePrice(price);
                const by = withPrice ? combinedByText(price) : null;
                return (
                  <li
                    key={price.planCode}
                    className="space-y-2 border-b border-neutral-100 pb-3 last:border-0 last:pb-0"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-medium tabular-nums break-words">
                          {planPriceRowText(price)}
                        </p>
                        {by && <p className="text-xs text-neutral-500 break-words">{by}</p>}
                      </div>
                      {editing !== price.planCode && (
                        <div className="flex flex-col gap-2 sm:flex-row sm:shrink-0">
                          {price.isActive && (
                            <Button
                              variant="outline"
                              className={TOUCH}
                              disabled={busy}
                              onClick={() => setEditing(price.planCode)}
                            >
                              {withPrice ? "Trocar" : "Combinar preço"}
                            </Button>
                          )}
                          {withPrice && (
                            <Button
                              variant="outline"
                              className={TOUCH}
                              disabled={busy}
                              onClick={() => {
                                setRemoveReason("");
                                setRemoving(price);
                              }}
                            >
                              Tirar
                            </Button>
                          )}
                        </div>
                      )}
                    </div>

                    {editing === price.planCode && (
                      <PlanPriceForm
                        price={price}
                        pending={save.isPending}
                        onCancel={() => setEditing(null)}
                        onSubmit={(amountInCents, reason) =>
                          save.mutate(
                            { storeId, planCode: price.planCode, amountInCents, reason },
                            {
                              onSuccess: (result) => {
                                keepCard(result);
                                setEditing(null);
                              },
                            },
                          )
                        }
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {cardNotices.map(({ planCode, text }) => (
            <p
              key={planCode}
              className="flex items-start gap-2 break-words rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{text}</span>
            </p>
          ))}

          {oldCharges.map((charge) => {
            const renewalCharge = isRenewalCharge(charge);
            // Na tolerância (o ciclo já acabou), o Pix da renovação não é trocado.
            const inGrace =
              renewalCharge &&
              !!charge.coversPeriodStart &&
              new Date(charge.coversPeriodStart).getTime() <= Date.now();
            const canRegenerate = renewalCharge ? !inGrace : canRegenerateUpgrade(charge.planCode);
            return (
              <div
                key={charge.id}
                className="space-y-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
              >
                <p className="flex items-start gap-2 break-words">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{oldPriceChargeText(charge)}</span>
                </p>
                {renewalCharge && inGrace && <p>{RENEWAL_IN_GRACE_TEXT}</p>}
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  {canRegenerate && (
                    <Button
                      className={TOUCH_WRAP}
                      disabled={busy}
                      onClick={() => setConfirming({ charge, action: "regenerate" })}
                    >
                      {`Gerar de novo com ${formatCents(charge.currentPriceInCents)}`}
                    </Button>
                  )}
                  {!renewalCharge && !canRegenerate && (
                    <Button
                      variant="outline"
                      className={TOUCH}
                      disabled={busy}
                      onClick={() => setConfirming({ charge, action: "cancel" })}
                    >
                      Cancelar este Pix
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    className={cn(TOUCH, "underline underline-offset-2")}
                    onClick={() => setDismissed((old) => new Set(old).add(charge.id))}
                  >
                    Deixar como está
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Tirar o preço ─────────────────────────────────────── */}
      <Dialog
        open={!!removing}
        onOpenChange={(open) => !remove.isPending && !open && setRemoving(null)}
      >
        {removing && (
          <DialogContent
            role="dialog"
            aria-labelledby={`${ids}-remove-title`}
            className="max-h-[88vh] overflow-y-auto"
          >
            <DialogHeader>
              <DialogTitle id={`${ids}-remove-title`}>
                {`Tirar o preço combinado do ${removeName}?`}
              </DialogTitle>
              <DialogDescription>
                {`A empresa volta a pagar ${formatCents(removing.catalogPriceInCents)}, o preço da tabela, a partir do próximo Pix. Pix já gerado não muda.`}
              </DialogDescription>
            </DialogHeader>
            <div>
              <Label htmlFor={`${ids}-remove-reason`}>Motivo</Label>
              <textarea
                id={`${ids}-remove-reason`}
                rows={3}
                maxLength={PLAN_PRICE_REASON_MAX}
                value={removeReason}
                onChange={(e) => setRemoveReason(e.target.value)}
                className={TEXTAREA}
                placeholder="Ex.: fim do desconto combinado"
              />
              <p className="mt-1 text-xs text-neutral-500 tabular-nums">
                {`${removeReason.length}/${PLAN_PRICE_REASON_MAX}`}
              </p>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                className={TOUCH}
                disabled={remove.isPending}
                onClick={() => setRemoving(null)}
              >
                Voltar
              </Button>
              <Button
                variant="destructive"
                className={TOUCH}
                disabled={remove.isPending || !isPlanPriceReasonOk(removeReason)}
                onClick={() =>
                  remove.mutate(
                    { storeId, planCode: removing.planCode, reason: removeReason.trim() },
                    {
                      onSuccess: (result) => {
                        keepCard(result);
                        setRemoving(null);
                      },
                    },
                  )
                }
              >
                {remove.isPending && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
                Tirar o preço
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* ── Confirmar: gerar de novo ou cancelar o Pix com valor antigo ── */}
      <Dialog
        open={!!confirming}
        onOpenChange={(open) => !busy && !open && setConfirming(null)}
      >
        {confirming && (
          <DialogContent
            role="dialog"
            aria-labelledby={`${ids}-confirm-title`}
            className="max-h-[88vh] overflow-y-auto"
          >
            <ConfirmText confirming={confirming} titleId={`${ids}-confirm-title`} />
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
                variant={confirming.action === "cancel" ? "destructive" : "default"}
                className={TOUCH}
                disabled={busy}
                onClick={confirm}
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {confirming.action === "cancel" ? "Sim, cancelar o Pix" : "Cancelar o antigo e gerar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}

function ConfirmText({ confirming, titleId }: { confirming: Confirming; titleId: string }) {
  const { charge, action } = confirming;
  const oldValue = formatCents(charge.amountInCents);
  const newValue = formatCents(charge.currentPriceInCents);
  if (action === "cancel") {
    return (
      <DialogHeader>
        <DialogTitle id={titleId}>Cancelar este Pix?</DialogTitle>
        <DialogDescription>
          {`O Pix de ${oldValue} deixa de valer e o plano da empresa não muda. Quando a empresa escolher o plano de novo, o Pix sai com ${newValue}.`}
        </DialogDescription>
      </DialogHeader>
    );
  }
  const byCompany = !isRenewalCharge(charge) && !charge.createdByAdminEmail;
  return (
    <DialogHeader>
      <DialogTitle id={titleId}>{`Gerar de novo com ${newValue}?`}</DialogTitle>
      <DialogDescription>
        {`O Pix de ${oldValue} será cancelado na Woovi. Se a empresa já tiver o código antigo, ele para de funcionar. Gerar de novo?`}
      </DialogDescription>
      {byCompany && (
        <p className="mt-2 text-sm text-[#1d1d1b]">
          Este Pix foi gerado pela empresa. O novo sai em nome da equipe: mande o código a ela.
        </p>
      )}
    </DialogHeader>
  );
}

/**
 * Formulário de "Combinar preço" ou "Trocar", aberto no lugar da linha do plano.
 * O valor digitado ("199,00") vira centavos inteiros antes de ir para a API.
 */
function PlanPriceForm({
  price,
  pending,
  onCancel,
  onSubmit,
}: {
  price: StorePlanPrice;
  pending: boolean;
  onCancel: () => void;
  onSubmit: (amountInCents: number, reason: string) => void;
}) {
  const [valueText, setValueText] = useState(() =>
    hasStorePrice(price) && price.storePriceInCents !== null
      ? centsToPriceInput(price.storePriceInCents)
      : "",
  );
  const [reason, setReason] = useState("");
  const ids = useId();

  const cents = parsePlanPriceInput(valueText);
  const inputError = planPriceInputError(cents);
  const valid = inputError === null && cents !== null;
  // Erro só depois de digitar alguma coisa: campo vazio não começa vermelho.
  const shownError = valueText.trim() ? inputError : null;
  const reasonOk = isPlanPriceReasonOk(reason);
  const name = planPriceName(price);
  const warning = valid
    ? oldAppsWarning({ amountInCents: cents, catalogPriceInCents: price.catalogPriceInCents })
    : null;

  return (
    <form
      className="space-y-3 rounded-lg bg-neutral-50 p-3"
      aria-label={`Preço combinado do ${name}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && reasonOk && !pending) onSubmit(cents, reason.trim());
      }}
    >
      <div>
        <Label htmlFor={`${ids}-value`}>Valor por mês (R$)</Label>
        <Input
          id={`${ids}-value`}
          inputMode="decimal"
          autoComplete="off"
          placeholder="199,00"
          value={valueText}
          onChange={(e) => setValueText(e.target.value)}
          aria-invalid={!!shownError}
          aria-describedby={shownError ? `${ids}-value-error` : undefined}
          className="mt-1 h-11 text-base sm:h-9 sm:text-sm"
        />
        {shownError && (
          <p id={`${ids}-value-error`} className="mt-1 text-xs text-red-700">
            {shownError}
          </p>
        )}
      </div>
      <div>
        <Label htmlFor={`${ids}-reason`}>Motivo</Label>
        <textarea
          id={`${ids}-reason`}
          rows={3}
          maxLength={PLAN_PRICE_REASON_MAX}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className={TEXTAREA}
          placeholder="Ex.: desconto combinado pelo Diego"
        />
        <p className="mt-1 text-xs text-neutral-500 tabular-nums">
          {`${reason.length}/${PLAN_PRICE_REASON_MAX}`}
        </p>
      </div>
      {valid && (
        <p className="text-sm text-[#1d1d1b] break-words">
          {planPriceDeltaText({
            amountInCents: cents,
            catalogPriceInCents: price.catalogPriceInCents,
            planName: name,
          })}
        </p>
      )}
      {warning && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{warning}</p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" className={TOUCH} disabled={!valid || !reasonOk || pending}>
          {pending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          Salvar preço
        </Button>
        <Button
          type="button"
          variant="outline"
          className={TOUCH}
          disabled={pending}
          onClick={onCancel}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}
