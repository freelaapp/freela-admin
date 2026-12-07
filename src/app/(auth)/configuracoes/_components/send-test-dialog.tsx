"use client";

import { useState } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { sendNotificationTest } from "@/modules/admin/infrastructure/notification-events-api";

/**
 * "Enviar teste" de uma mensagem. O número é o que a pessoa digitou, sem mudar nada (a API valida);
 * fica guardado na tela durante a sessão para o próximo teste.
 */
export function SendTestDialog({
  eventKey,
  name,
  phone,
  onPhoneChange,
  onClose,
}: {
  eventKey: string;
  name: string;
  phone: string;
  onPhoneChange: (phone: string) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = phone.replace(/\D/g, "").length >= 10;

  async function send() {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      await sendNotificationTest(eventKey, phone);
      toast.success("Teste enviado.");
      onClose();
    } catch (err) {
      const message = getAxiosErrorMessage(err, "O teste não saiu.");
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent role="dialog" aria-modal="true" aria-labelledby="send-test-title">
        <DialogHeader>
          <DialogTitle id="send-test-title">Enviar teste de “{name}”</DialogTitle>
          <DialogDescription>A mensagem de teste chega no seu WhatsApp, pelo número oficial.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
          <Label htmlFor="meta-test-phone">Seu WhatsApp (com DDD)</Label>
          <Input
            id="meta-test-phone"
            placeholder="(11) 98888-7777"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => onPhoneChange(e.target.value)}
          />
          {error && (
            <p role="alert" className="text-xs text-red-600">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" className="min-h-11 sm:min-h-0" onClick={onClose} disabled={busy}>
            Voltar
          </Button>
          <Button className="min-h-11 sm:min-h-0" onClick={send} disabled={!valid || busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {valid ? `Enviar teste para ${phone.trim()}` : "Enviar teste"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
