"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { vipDeleteNameMatches } from "@/modules/admin/application/vip-groups-presentation";

/**
 * "Excluir grupo VIP" em duas etapas: a pessoa lê o que acontece e digita o nome do grupo.
 * Só super-admin vê o botão (a API também recusa os demais). Nada é apagado do histórico.
 */
export function DeleteVipGroupDialog({
  groupName,
  isPending,
  onConfirm,
  onClose,
}: {
  groupName: string;
  isPending: boolean;
  onConfirm: (typedName: string) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const matches = vipDeleteNameMatches(typed, groupName);

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Excluir grupo VIP</DialogTitle>
          <DialogDescription>
            O que acontece ao excluir:
          </DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm text-[#1d1d1b]">
          <li>Todos saem da lista VIP desta loja.</li>
          <li>As vagas abertas que eram só para os VIPs voltam a ser públicas.</li>
          <li>O bot sai do grupo no WhatsApp; se não conseguir, avisamos para você sair pelo celular.</li>
          <li>O histórico fica guardado. Dá para criar o grupo de novo depois.</li>
        </ul>
        <div className="space-y-1.5">
          <Label htmlFor="dvg-name">
            Para confirmar, digite o nome do grupo: <strong>{groupName}</strong>
          </Label>
          <Input id="dvg-name" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={!matches || isPending}
            onClick={() => onConfirm(typed)}
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Excluindo...
              </>
            ) : (
              "Excluir grupo VIP"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
