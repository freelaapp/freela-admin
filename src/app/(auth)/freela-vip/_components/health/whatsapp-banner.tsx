"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBrasilia } from "@/modules/admin/application/vip-health-presentation";
import type { VipOverview } from "@/modules/admin/infrastructure/vip-health-api";
import { ReconnectDialog } from "./reconnect-dialog";

/**
 * Faixa do WhatsApp principal. Só aparece com ele fora (vermelha) ou sem conferência (amarela, `connected: null`
 * nunca é tratado como desconectado). Uma correção só, vale para todos os grupos.
 */
export function WhatsappBanner({
  whatsapp,
  canAdmin,
  onCheck,
  checking,
}: {
  whatsapp: VipOverview["whatsapp"];
  canAdmin: boolean;
  onCheck: () => void;
  checking: boolean;
}) {
  const [reconnecting, setReconnecting] = useState(false);
  if (whatsapp.connected === true) return null;
  const down = whatsapp.connected === false;
  return (
    <div
      role={down ? "alert" : "status"}
      className={`flex flex-col gap-3 rounded-xl border p-4 text-[13px] ${down ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}
    >
      <p className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          {down ? (
            <>
              <strong>✗ O WhatsApp principal está desconectado</strong> (última conferência {formatBrasilia(whatsapp.checkedAt)}). Enquanto ele estiver fora, nenhum grupo é criado, nenhum convite sai pelo WhatsApp e ninguém novo aparece nos grupos. A janela VIP nas vagas continua valendo no app.
            </>
          ) : (
            <>
              <strong>! Não deu para conferir o WhatsApp principal agora</strong> (última conferência {formatBrasilia(whatsapp.checkedAt)}). Os dados dos grupos podem estar desatualizados.
            </>
          )}
        </span>
      </p>
      {whatsapp.error && (
        <details className="text-[12px]">
          <summary className="cursor-pointer">Ver a mensagem original</summary>
          <p className="mt-1 break-words">{whatsapp.error}</p>
        </details>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        {down && canAdmin && (
          <Button className="h-11 w-full sm:w-auto md:h-9" onClick={() => setReconnecting(true)}>
            Reconectar o WhatsApp (QR)
          </Button>
        )}
        <Button variant="outline" className="h-11 w-full bg-white sm:w-auto md:h-9" disabled={checking} onClick={onCheck}>
          {checking && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}
          Conferir de novo
        </Button>
      </div>
      {reconnecting && <ReconnectDialog panelUrl={whatsapp.panelUrl} onCheck={onCheck} checking={checking} onClose={() => setReconnecting(false)} />}
    </div>
  );
}
