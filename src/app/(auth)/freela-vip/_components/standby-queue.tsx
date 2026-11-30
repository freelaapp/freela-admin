"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useVipRole, useVipStandby, useVipStandbyDecision } from "@/modules/admin/application/use-freela-vip";
import { STANDBY_NOT_APPROVE_CONFIRM, vipWaitingLabel } from "@/modules/admin/application/vip-standby-presentation";
import type { VipStandbyItem } from "@/modules/admin/infrastructure/freela-vip-api";
import { QueryError } from "./query-error";

/**
 * Fila do stand-by: quem aceitou o convite e espera análise. A Rebeca e o super-admin (VIP_APPROVE)
 * aprovam ou não aprovam; quem só tem VIP_ADMIN vê a fila, sem os botões. Cada número vem com a conta e a fonte.
 */
export function StandbyQueue() {
  const role = useVipRole();
  const { data, isLoading, isError, refetch } = useVipStandby();
  const { approve, notApprove } = useVipStandbyDecision();
  const [declining, setDeclining] = useState<VipStandbyItem | null>(null);
  const [note, setNote] = useState("");

  if (isLoading) return <div className="py-8 text-[#94A3B8]"><Loader2 className="h-5 w-5 animate-spin" aria-hidden /></div>;
  if (isError || !data) return <QueryError message="Não foi possível carregar o stand-by." onRetry={() => refetch()} />;
  if (!data.enabled) {
    return (
      <p role="status" className="rounded-lg border border-[#E2E8F0] bg-white p-4 text-[13px] text-[#64748B]">
        O stand-by está desligado. Quando for ligado, quem aceitar o convite do grupo aparece aqui para a equipe analisar.
      </p>
    );
  }

  const decideBusy = approve.isPending || notApprove.isPending;

  return (
    <div className="flex flex-col gap-4">
      {data.cycles.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Aprovados por ciclo">
          {data.cycles.map((c) => (
            <li key={c.cycleId} className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-[13px]">
              <span className="font-medium text-[#0F172A]">{c.cycleName}</span>
              <span className="ml-2 text-[#475569]">{c.text}</span>
              <span className="ml-2 text-[#64748B]">({c.waiting} aguardando)</span>
              {c.approved >= c.targetVacancies && c.targetVacancies > 0 && (
                <Badge variant="warning" className="ml-2">Meta atingida</Badge>
              )}
            </li>
          ))}
        </ul>
      )}

      {data.items.length === 0 ? (
        <p className="rounded-lg border border-[#E2E8F0] bg-white p-6 text-center text-[13px] text-[#94A3B8]">
          Ninguém aguardando análise agora.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.items.map((item) => (
            <li key={item.id} className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#0F172A]">{item.name ?? "Freela"}</p>
                  <p className="text-[12px] text-[#64748B]">{item.cycleName} · {vipWaitingLabel(item.waitingDays)}</p>
                </div>
                {role.canApprove && (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={decideBusy} onClick={() => approve.mutate(item.id)}>
                      {approve.isPending && approve.variables === item.id && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}
                      Aprovar
                    </Button>
                    <Button size="sm" variant="outline" disabled={decideBusy} onClick={() => { setNote(""); setDeclining(item); }}>
                      Não aprovar
                    </Button>
                  </div>
                )}
              </div>
              <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {item.facts.map((f) => (
                  <li key={f.key} className="rounded-lg bg-[#F8FAFC] p-2.5">
                    <p className="text-[11.5px] uppercase tracking-wide text-[#64748B]">{f.label}</p>
                    <p className="text-[14px] font-semibold text-[#0F172A]">{f.valueLabel}</p>
                    <p className="text-[12px] text-[#475569]">{f.calculation}</p>
                    <p className="text-[11.5px] text-[#94A3B8]">Fonte: {f.source}</p>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}

      {!role.canApprove && data.items.length > 0 && (
        <p className="text-[12.5px] text-[#64748B]">Só quem tem a permissão “Aprovar stand-by” (a equipe de seleção e o super-admin) decide. Você pode acompanhar a fila.</p>
      )}

      {declining && (
        <Dialog open onOpenChange={(v) => { if (!v && !notApprove.isPending) setDeclining(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Não aprovar {declining.name ?? "esta pessoa"}?</DialogTitle>
              <DialogDescription>{STANDBY_NOT_APPROVE_CONFIRM}</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="standby-note">Nota interna (opcional)</Label>
              <textarea
                id="standby-note"
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
                className="min-h-[90px] w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-sm"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" disabled={notApprove.isPending} onClick={() => setDeclining(null)}>Voltar</Button>
              <Button
                variant="destructive"
                disabled={notApprove.isPending}
                onClick={() => notApprove.mutate({ applicationId: declining.id, note }, { onSuccess: () => setDeclining(null) })}
              >
                {notApprove.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Não aprovar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
