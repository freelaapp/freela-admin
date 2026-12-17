"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVipHealthMutations } from "@/modules/admin/application/use-vip-health";
import {
  RESEND_ALL_STOP_TEXT,
  resendAllConfirmText,
  resendAllNobodyText,
  resendAllPace,
  resendAllRunningText,
  resendAllStartedText,
  sendBlockReason,
} from "@/modules/admin/application/vip-health-presentation";
import type { ResendAllStart, VipResendAll } from "@/modules/admin/infrastructure/vip-health-api";
import { ConfirmDialog } from "./confirm-dialog";

/** "Reenviar convite para todos": parado (botão ou o porquê de não ter ninguém) ou rodando (situação e "Parar"). */
export function ResendAllBlock({ contractorUserId, resendAll, whatsappConnected }: { contractorUserId: string; resendAll: VipResendAll; whatsappConnected: boolean | null }) {
  const [dialog, setDialog] = useState<"start" | "stop" | null>(null);
  const [started, setStarted] = useState<ResendAllStart | null>(null);
  const { resendAll: start, stopAll } = useVipHealthMutations(contractorUserId);
  const r = resendAll;
  const nobody = resendAllNobodyText(r);

  return (
    <div className="flex flex-col gap-2 text-[13px] text-[#475569]">
      {started && <p role="status" className="rounded-lg border border-[#E2E8F0] bg-white p-3 text-[#0F172A]">{resendAllStartedText(started)}</p>}
      {r.running ? (
        <div className="flex flex-col gap-2 rounded-lg border border-[#E2E8F0] bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-[#0F172A]">{resendAllRunningText(r)}</p>
            <p className="text-[12px] text-[#64748B]">Ritmo: {resendAllPace(r)}.</p>
            {r.waitingTomorrow && <p className="text-[12px] text-amber-800">O WhatsApp recusou mensagens hoje. O envio volta amanhã.</p>}
          </div>
          <Button variant="outline" className="h-11 w-full sm:w-auto md:h-9" onClick={() => setDialog("stop")}>Parar reenvio</Button>
        </div>
      ) : r.eligible > 0 ? (
        <Button variant="outline" className="h-11 w-full sm:w-auto sm:self-start md:h-9" onClick={() => setDialog("start")}>
          <Send className="mr-1 h-4 w-4" aria-hidden /> Reenviar convite para todos ({r.eligible})
        </Button>
      ) : (
        nobody && <p className="text-[12px] text-[#64748B]">{nobody}</p>
      )}
      {dialog === "start" && (
        <ConfirmDialog
          title={`Reenviar o convite para ${r.eligible} ${r.eligible === 1 ? "pessoa" : "pessoas"}?`}
          text={resendAllConfirmText(r)}
          confirmLabel="Reenviar convite para todos"
          pending={start.isPending}
          disabledReason={sendBlockReason({ connected: whatsappConnected, selected: r.eligible })}
          onClose={() => setDialog(null)}
          onConfirm={() => start.mutate(undefined, { onSuccess: setStarted, onSettled: () => setDialog(null) })}
        />
      )}
      {dialog === "stop" && (
        <ConfirmDialog
          title="Parar o reenvio?"
          text={RESEND_ALL_STOP_TEXT}
          confirmLabel="Parar reenvio"
          pending={stopAll.isPending}
          onClose={() => setDialog(null)}
          onConfirm={() => stopAll.mutate(undefined, { onSuccess: () => setStarted(null), onSettled: () => setDialog(null) })}
        />
      )}
    </div>
  );
}
