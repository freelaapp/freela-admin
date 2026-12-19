"use client";

import { useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useReleaseVacancyVipWindow, useVacancyVipWindow } from "@/modules/admin/application/use-freela-vip";
import { useVacancyShift } from "@/lib/vacancy-clock-context";
import { VIP_RELEASE_CONFIRM, vipWindowLine } from "@/modules/admin/application/vip-priority-presentation";
import { useAuth } from "@/modules/auth/application/use-auth";

/**
 * Janela VIP da vaga (entrega 8): até quando ela está só no grupo VIP, ou quem liberou e quando, e o botão
 * "Liberar para todos agora". Só aparece para vaga em janela (ou já liberada) e com a chave ligada na API.
 */
export function VacancyVipWindow({ vacancyId }: { vacancyId: string }) {
  const { data } = useVacancyVipWindow(vacancyId);
  const release = useReleaseVacancyVipWindow(vacancyId);
  const { hasPermission } = useAuth();
  const [confirming, setConfirming] = useState(false);

  const shift = useVacancyShift();
  const line = vipWindowLine(data, new Date(), shift);
  if (!data || !line) return null;
  const mayRelease = hasPermission("JOBS") || hasPermission("VIP_ADMIN");

  return (
    <div
      data-testid="janela-vip-vaga"
      className="flex flex-col gap-2 rounded-lg border border-[#c7d2fe] bg-[#eef2ff] p-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex min-w-0 items-start gap-2 text-[13px] text-[#312e81]">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>{line}</span>
      </p>
      {data.canRelease && data.status === "OPEN" && mayRelease && (
        <Button type="button" size="sm" variant="outline" className="shrink-0 self-start sm:self-auto" onClick={() => setConfirming(true)}>
          Liberar para todos agora
        </Button>
      )}
      <Dialog open={confirming} onOpenChange={(open) => !release.isPending && setConfirming(open)}>
        <DialogContent role="dialog" aria-modal="true" aria-label="Liberar para todos agora">
          <DialogHeader>
            <DialogTitle>Liberar esta vaga para todos agora?</DialogTitle>
            <DialogDescription>{VIP_RELEASE_CONFIRM}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={release.isPending} onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={release.isPending}
              onClick={() => release.mutate(undefined, { onSettled: () => setConfirming(false) })}
            >
              {release.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Liberar agora"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
