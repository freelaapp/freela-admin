"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { fetchZoneGroupName, useCreateZoneGroup } from "@/modules/admin/application/use-city-zones";
import { parsePhonesInput } from "@/modules/admin/application/whatsapp-groups-presentation";
import type { CityZone } from "@/modules/admin/infrastructure/city-zones-api";

/** Cria o grupo de WhatsApp da zona (nome padrão montado pela API) já ligado a ela. */
export function CreateZoneGroupDialog({
  zone,
  city,
  uf,
  onClose,
}: {
  zone: CityZone;
  city: string;
  uf: string;
  onClose: () => void;
}) {
  const create = useCreateZoneGroup();
  const [sequence, setSequence] = useState("");
  const [participants, setParticipants] = useState("");
  const [preview, setPreview] = useState<{ name: string | null; labelError: string | null } | null>(null);
  const seq = /^\d+$/.test(sequence.trim()) ? Number(sequence.trim()) : undefined;

  useEffect(() => {
    let cancelled = false;
    fetchZoneGroupName(zone.id, seq)
      .then((r) => !cancelled && setPreview(r))
      .catch(() => !cancelled && setPreview(null));
    return () => {
      cancelled = true;
    };
  }, [zone.id, seq]);

  const submit = async () => {
    try {
      const g = await create.mutateAsync({
        zoneId: zone.id,
        city,
        uf,
        participants: parsePhonesInput(participants),
        ...(seq && seq >= 2 ? { sequence: seq } : {}),
      });
      toast.success(`Grupo "${g.name}" criado e ligado à zona ${zone.name}.`);
      onClose();
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível criar o grupo. Verifique a conexão da instância e os participantes."));
    }
  };

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !create.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Criar grupo da zona {zone.name}</DialogTitle>
          <DialogDescription>
            O nome sai no padrão e o grupo já fica ligado à zona. Depois, convide os membros pelo link de convite do grupo no WhatsApp.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="zg-seq">Nº do grupo (opcional)</Label>
            <Input
              id="zg-seq"
              value={sequence}
              inputMode="numeric"
              maxLength={2}
              placeholder="2"
              onChange={(e) => setSequence(e.target.value.replace(/\D/g, ""))}
            />
            <p className="text-[11px] text-[#737373]">Use 2, 3… quando o grupo 1 da zona encher (o WhatsApp limita a 1.024 pessoas).</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="zg-part">Participantes iniciais (opcional, telefones com DDD)</Label>
            <Input id="zg-part" value={participants} placeholder="11999999999, 11988888888" onChange={(e) => setParticipants(e.target.value)} />
            <p className="text-[11px] text-[#737373]">Os números padrão da tela entram também.</p>
          </div>
          {preview?.name && (
            <div className="rounded-lg bg-[#f7f7f7] px-3 py-2 text-sm">
              Nome do grupo: <span className="font-semibold">{preview.name}</span>
            </div>
          )}
          {preview?.labelError && (
            <p role="alert" className="text-[12px] text-red-700">
              {preview.labelError}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={create.isPending}>
            Cancelar
          </Button>
          <Button
            onClick={submit}
            disabled={create.isPending || !!preview?.labelError}
            className="bg-[#eca826] text-white hover:bg-[#d8961f]"
          >
            {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Criar grupo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
