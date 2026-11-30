"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { VipGroupDetails } from "@/modules/admin/infrastructure/vip-groups-api";

/**
 * Bloco "Descrição para colar no grupo": aparece quando o WhatsApp recusou trocar a descrição e a API
 * devolveu o texto pronto (`manualDescription`). Mostra os avisos, o texto e o botão Copiar.
 * Usado no diálogo de criar grupo (aba VIP) e na tela da loja (criar / aplicar descrição).
 */
export function ManualDescriptionBox({ details, idPrefix = "mdb" }: { details: VipGroupDetails; idPrefix?: string }) {
  const text = details.manualDescription;
  return (
    <div className="space-y-3">
      {details.warnings.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-[#1d1d1b]">
          {details.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {text && (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-manual`}>Descrição para colar no grupo</Label>
          <textarea
            id={`${idPrefix}-manual`}
            readOnly
            value={text}
            className="max-h-[40vh] min-h-[140px] w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-sm"
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              navigator.clipboard?.writeText(text).then(
                () => toast.success("Descrição copiada."),
                () => toast.error("Não foi possível copiar. Selecione o texto e copie."),
              );
            }}
          >
            Copiar descrição
          </Button>
        </div>
      )}
    </div>
  );
}
