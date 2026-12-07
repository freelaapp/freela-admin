"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * "Reconectar o WhatsApp principal". Versão provisória (passos): a API ainda não entrega o QR, só o endereço do painel
 * da Z-API (`panelUrl`, pode vir nulo).
 */
export function ReconnectDialog({
  panelUrl,
  onCheck,
  checking,
  onClose,
}: {
  panelUrl: string | null;
  onCheck: () => void;
  checking: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent role="dialog" aria-modal="true" aria-labelledby="reconnect-title">
        <DialogHeader>
          <DialogTitle id="reconnect-title">Reconectar o WhatsApp principal</DialogTitle>
          <DialogDescription>Faça isso no celular do número principal do Freela.</DialogDescription>
        </DialogHeader>
        <ol className="max-h-[55vh] list-decimal space-y-2 overflow-y-auto pl-5 text-sm text-[#1d1d1b]">
          <li>Pegue o celular do número principal.</li>
          <li>No WhatsApp, abra Aparelhos conectados e toque em Conectar um aparelho.</li>
          <li>
            Leia o código no painel da Z-API.{" "}
            {panelUrl ? (
              <a href={panelUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-[#b7791f] underline">
                Abrir o painel da Z-API
              </a>
            ) : (
              <span className="text-[#64748B]">(o endereço do painel não veio da API)</span>
            )}
          </li>
          <li>Volte aqui e toque em Conferir de novo.</li>
        </ol>
        <DialogFooter>
          <Button variant="outline" className="h-11 md:h-9" onClick={onClose}>Fechar</Button>
          <Button className="h-11 md:h-9" disabled={checking} onClick={onCheck}>
            {checking && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}
            Conferir de novo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
