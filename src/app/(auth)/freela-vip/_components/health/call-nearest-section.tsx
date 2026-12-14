"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVipCallPreview, useVipHealthMutations } from "@/modules/admin/application/use-vip-health";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import {
  distanceText,
  inviteConfirmText,
  inviteConfirmTitle,
  inviteErrorText,
  inviteResultText,
  inviteSendLabel,
  PAUSED_HINT,
  ratingText,
  remainingAfterSend,
  sendBlockReason,
} from "@/modules/admin/application/vip-health-presentation";
import { vipErrorCode, type GroupSummary, type VipGroupConfig } from "@/modules/admin/infrastructure/vip-health-api";
import { QueryError } from "../query-error";
import { ConfirmDialog } from "./confirm-dialog";

/**
 * "Chamar os mais próximos": prévia na própria seção (nada é enviado) e, com `autoCallEnabled`, o envio em 3 cliques
 * (botão do cartão, "Enviar n convites", confirmar). Com a chave desligada NÃO existe caminho até o POST de envio.
 */
export function CallNearestSection({
  summary,
  config,
  whatsappConnected,
  autoCallEnabled,
  canAdmin,
  paused = false,
  onChangeFilter,
}: {
  summary: GroupSummary;
  config: VipGroupConfig;
  whatsappConnected: boolean | null;
  autoCallEnabled: boolean;
  canAdmin: boolean;
  /** Grupo pausado (loja fora do Premium): a API recusa o envio (409), então o botão fica desligado. */
  paused?: boolean;
  onChangeFilter: () => void;
}) {
  const id = summary.contractorUserId;
  const preview = useVipCallPreview(id, true);
  const { call } = useVipHealthMutations(id);
  // Guarda quem foi DESmarcado (e não quem está marcado): uma releitura da prévia não re-marca ninguém.
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const candidates = preview.data?.candidates ?? [];
  const selected = candidates.filter((c) => !excluded.has(c.providerGlobalId));
  const canSend = autoCallEnabled && canAdmin;
  const cap = Math.max(0, summary.wave.dailyCap - summary.wave.sentToday);
  const block = paused ? PAUSED_HINT : sendBlockReason({ connected: whatsappConnected, selected: selected.length });

  const toggle = (pid: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });

  const roles = config.roles.length > 0 ? config.roles.join(", ") : "nenhuma função escolhida";
  const filterText = `até ${config.radiusKm} km de alguma loja · ${roles} · nota ${config.minRating.toLocaleString("pt-BR")}+ e ${config.minCompletedServices} ${config.minCompletedServices === 1 ? "serviço" : "serviços"}`;

  const send = (ids: string[]) =>
    call.mutate(ids, {
      onSuccess: (r) => {
        setConfirmIds(null);
        setExcluded(new Set());
        setResult({ ok: true, text: inviteResultText(r.invited, r.skipped.length) });
      },
      onError: (e) => {
        setConfirmIds(null);
        setResult({ ok: false, text: inviteErrorText(vipErrorCode(e), getAxiosErrorMessage(e, "Não foi possível enviar os convites.")) });
      },
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 text-[13px] text-[#475569] sm:flex-row sm:items-start sm:justify-between">
        <p><strong className="text-[#0F172A]">Filtro:</strong> {filterText}</p>
        {canAdmin && (
          <Button variant="outline" className="h-11 w-full sm:w-auto md:h-9" onClick={onChangeFilter}>Mudar o filtro</Button>
        )}
      </div>
      <p className="text-[13px] tabular-nums text-[#0F172A]">
        {summary.candidatesNow} passam no filtro · faltam {summary.belowTarget} para a meta · hoje cabem {cap} convites
      </p>

      {/* aria-live: o resultado do envio é anunciado */}
      <div aria-live="polite">
        {result && (
          <p role={result.ok ? "status" : "alert"} className={`rounded-lg border px-3 py-2 text-[13px] ${result.ok ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-800"}`}>
            {result.text}
          </p>
        )}
      </div>

      {paused && (
        <p role="note" className="rounded-lg border border-[#CBD5E1] bg-[#F1F5F9] px-3 py-2 text-[13px] text-[#334155]">
          Grupo pausado: nenhuma loja dele está no Premium, então ninguém pode ser chamado agora.
        </p>
      )}

      {!autoCallEnabled && (
        <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          O envio de convites ainda não está ligado no servidor. Esta é só a prévia: nada é enviado.
        </p>
      )}

      {preview.isLoading ? (
        <div className="flex justify-center py-8 text-[#94A3B8]"><Loader2 className="h-5 w-5 animate-spin" aria-hidden /></div>
      ) : preview.isError ? (
        <QueryError message="Não foi possível montar a prévia." onRetry={() => preview.refetch()} />
      ) : paused ? null : candidates.length === 0 ? (
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 text-[13px] text-[#475569]">
          <p>Ninguém passa no filtro agora ({filterText}). Aumente o raio ou inclua outras funções.</p>
        </div>
      ) : (
        <>
          <p className="text-[13px] font-medium text-[#0F172A]">Esta leva: {candidates.length} {candidates.length === 1 ? "pessoa" : "pessoas"}, das mais perto para as mais longe</p>
          <ul className="flex flex-col divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0] bg-white">
            {candidates.map((c) => {
              const checked = !excluded.has(c.providerGlobalId);
              return (
                <li key={c.providerGlobalId}>
                  <label className={`flex min-h-12 items-center gap-3 px-3 py-2 text-[13px] ${canSend ? "cursor-pointer" : ""}`}>
                    {canSend && (
                      <input
                        type="checkbox"
                        className="h-5 w-5 shrink-0"
                        checked={checked}
                        onChange={() => toggle(c.providerGlobalId)}
                        aria-label={`Convidar ${c.name}`}
                      />
                    )}
                    <span className="flex min-w-0 flex-1 flex-col md:grid md:grid-cols-[1.4fr_1.4fr_0.8fr_0.6fr] md:items-center md:gap-3">
                      <span className="truncate font-medium text-[#0F172A]">{c.name}</span>
                      <span className="text-[#64748B]">{distanceText(c.distanceKm, c.nearestStoreName)}</span>
                      <span className="tabular-nums text-[#64748B]">{ratingText(c.rating, undefined)}</span>
                      <span className="tabular-nums text-[#64748B]">{c.completedServices} serviços</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {canSend && (paused || candidates.length > 0) && (
        <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-[#E2E8F0] bg-white px-4 py-3 md:static md:mx-0 md:flex-row md:items-center md:justify-between md:border-0 md:px-0">
          <p className="text-[13px] tabular-nums text-[#475569]">{paused ? "Nenhum convite pode sair agora" : `${selected.length} de ${candidates.length} marcados`}</p>
          <div className="flex flex-col gap-1">
            <Button className="h-12 w-full md:h-9 md:w-auto" disabled={paused || !!block || call.isPending} onClick={() => setConfirmIds(selected.map((c) => c.providerGlobalId))}>
              {call.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}
              {paused ? "Enviar convites" : inviteSendLabel(selected.length)}
            </Button>
            {block && <p className="text-[12px] text-red-700">{block}</p>}
          </div>
        </div>
      )}

      {confirmIds && (
        <ConfirmDialog
          title={inviteConfirmTitle(confirmIds.length)}
          text={inviteConfirmText(summary.groupName, remainingAfterSend(summary.wave, confirmIds.length))}
          confirmLabel={inviteSendLabel(confirmIds.length)}
          pending={call.isPending}
          disabledReason={sendBlockReason({ connected: whatsappConnected, selected: confirmIds.length })}
          onClose={() => setConfirmIds(null)}
          onConfirm={() => send(confirmIds)}
        />
      )}
    </div>
  );
}
