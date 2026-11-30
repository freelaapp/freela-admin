"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { useSetGroupZone, useSetUnitZone, useUpdateCityZone } from "@/modules/admin/application/use-city-zones";
import {
  ZONE_LABEL_HELP,
  groupUnitsByZone,
  groupsCountLabel,
  linkGroupEffect,
  unitsCountLabel,
  type ZoneRow,
} from "@/modules/admin/application/city-zones-presentation";
import type { CityZone, CityZoneGroup, CityZonesDetail } from "@/modules/admin/infrastructure/city-zones-api";
import type { AdminGroupView } from "@/modules/admin/infrastructure/whatsapp-groups-api";
import { CreateZoneGroupDialog } from "./create-zone-group-dialog";

/** Lista das zonas com os distritos, o nome editável e os grupos ligados a cada uma. */
export function ZoneList({
  detail,
  groups,
}: {
  detail: CityZonesDetail;
  /** Grupos de cidade da tela (para ligar um grupo existente a uma zona). */
  groups: AdminGroupView[];
}) {
  const rows = useMemo(() => groupUnitsByZone(detail.zones, detail.units), [detail.zones, detail.units]);
  const [unitsOf, setUnitsOf] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<CityZone | null>(null);
  const [linking, setLinking] = useState<CityZone | null>(null);
  const [creating, setCreating] = useState<CityZone | null>(null);
  const groupsOf = (zoneId: string) => detail.groups.filter((g) => g.zoneId === zoneId);
  const unitsRow = rows.find((r) => r.zone.id === unitsOf) ?? null;

  return (
    <section className="space-y-3 rounded-xl border border-[#e5e5e5] bg-white p-4">
      <div>
        <h3 className="text-base font-semibold text-[#1d1d1b]">Zonas e distritos</h3>
        <p className="text-[13px] text-[#525252]">
          Cada zona junta distritos da cidade e tem seus grupos de WhatsApp. O grupo recebe a vaga quando ela cai na zona dele.
        </p>
      </div>
      <ul className="divide-y divide-[#f0f0f0]">
        {rows.map(({ zone, units }) => {
          const zoneGroups = groupsOf(zone.id);
          return (
            <li key={zone.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#1d1d1b]">{zone.name}</span>
                {zone.officialName && zone.officialName !== zone.name && (
                  <span className="text-[12px] text-[#737373]">({zone.officialName})</span>
                )}
                <Badge variant={zone.active ? "success" : "muted"}>{zone.active ? "Ativa" : "Desativada"}</Badge>
                <span className="text-[12px] text-[#737373]">
                  {unitsCountLabel(units.length)} · {groupsCountLabel(zoneGroups.length)}
                </span>
              </div>
              {zone.description && <p className="text-[12px] text-[#525252]">{zone.description}</p>}
              {zoneGroups.length > 0 && (
                <ul className="space-y-1 text-[13px]">
                  {zoneGroups.map((g) => (
                    <ZoneGroupLine key={g.id} group={g} />
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setUnitsOf(zone.id)}>
                  Ver distritos
                </Button>
                <Button size="sm" variant="outline" onClick={() => setRenaming(zone)}>
                  Editar nome
                </Button>
                <Button size="sm" variant="outline" onClick={() => setLinking(zone)} disabled={!zone.active}>
                  Ligar grupo existente
                </Button>
                <Button size="sm" variant="outline" onClick={() => setCreating(zone)} disabled={!zone.active}>
                  Criar grupo
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      {unitsRow && (
        <UnitsDialog row={unitsRow} detail={detail} onClose={() => setUnitsOf(null)} />
      )}
      {renaming && <RenameZoneDialog zone={renaming} onClose={() => setRenaming(null)} />}
      {linking && <LinkGroupDialog zone={linking} detail={detail} groups={groups} onClose={() => setLinking(null)} />}
      {creating && <CreateZoneGroupDialog zone={creating} city={detail.settings.cityName} uf={detail.settings.uf} onClose={() => setCreating(null)} />}
    </section>
  );
}

function ZoneGroupLine({ group }: { group: CityZoneGroup }) {
  const set = useSetGroupZone();
  const unlink = async () => {
    try {
      await set.mutateAsync({ groupId: group.id });
      toast.success(`"${group.name}" voltou a ser grupo da cidade toda.`);
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível desligar o grupo da zona."));
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="text-[#1d1d1b]">{group.name}</span>
      <Button size="sm" variant="ghost" onClick={unlink} disabled={set.isPending}>
        Voltar para a cidade toda
      </Button>
    </li>
  );
}

function UnitsDialog({ row, detail, onClose }: { row: ZoneRow; detail: CityZonesDetail; onClose: () => void }) {
  const setUnit = useSetUnitZone();
  const activeZones = detail.zones.filter((z) => z.active);
  const move = async (unitCode: string, zoneId: string, unitName: string) => {
    try {
      await setUnit.mutateAsync({ cityIbgeCode: detail.settings.cityIbgeCode, unitCode, zoneId });
      toast.success(`${unitName} mudou de zona.`);
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível mudar o distrito de zona."));
    }
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Distritos de {row.zone.name}</DialogTitle>
          <DialogDescription>
            {unitsCountLabel(row.units.length)}. Trocar um distrito de zona vale para as próximas vagas.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-[55vh] divide-y divide-[#f0f0f0] overflow-y-auto">
          {row.units.map((u) => (
            <li key={u.unitCode} className="flex items-center gap-2 py-1.5 text-sm">
              <span className="flex-1">
                {u.unitName}
                {!u.hasPolygon && <span className="ml-1 text-[11px] text-amber-700">(sem limite no mapa)</span>}
              </span>
              <NativeSelect
                aria-label={`Zona de ${u.unitName}`}
                className="w-40"
                value={row.zone.id}
                disabled={setUnit.isPending}
                onChange={(e) => move(u.unitCode, e.target.value, u.unitName)}
              >
                {activeZones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </NativeSelect>
            </li>
          ))}
          {row.units.length === 0 && <li className="py-2 text-sm text-[#737373]">Nenhum distrito nesta zona.</li>}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RenameZoneDialog({ zone, onClose }: { zone: CityZone; onClose: () => void }) {
  const update = useUpdateCityZone();
  const [name, setName] = useState(zone.name);
  const [description, setDescription] = useState(zone.description ?? "");
  const [active, setActive] = useState(zone.active);
  const save = async () => {
    try {
      await update.mutateAsync({ zoneId: zone.id, patch: { name: name.trim(), description: description.trim(), active } });
      toast.success("Zona salva.");
      onClose();
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível salvar a zona."));
    }
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !update.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar zona</DialogTitle>
          <DialogDescription>O código oficial ({zone.code}) não muda. O nome entra no nome dos grupos novos.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="zone-name">Nome</Label>
            <Input id="zone-name" value={name} onChange={(e) => setName(e.target.value)} />
            <p className="text-[11px] text-[#737373]">{ZONE_LABEL_HELP}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="zone-desc">Descrição (bairros, para a equipe)</Label>
            <Input id="zone-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Zona ativa (desativada, ela não recebe vaga)
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={update.isPending}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={update.isPending} className="bg-[#eca826] text-white hover:bg-[#d8961f]">
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LinkGroupDialog({
  zone,
  detail,
  groups,
  onClose,
}: {
  zone: CityZone;
  detail: CityZonesDetail;
  groups: AdminGroupView[];
  onClose: () => void;
}) {
  const set = useSetGroupZone();
  const [search, setSearch] = useState("");
  const zoneName = (id: string | null) => detail.zones.find((z) => z.id === id)?.name ?? null;
  const rows = groups
    .filter((g) => g.kind === "CITY" && g.uf === detail.settings.uf)
    .filter((g) => !search.trim() || g.name.toLowerCase().includes(search.trim().toLowerCase()));
  const link = async (g: AdminGroupView) => {
    try {
      await set.mutateAsync({ groupId: g.id, zoneId: zone.id });
      toast.success(`"${g.name}" agora é da zona ${zone.name}.`);
      onClose();
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível ligar o grupo à zona."));
    }
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !set.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ligar grupo à zona {zone.name}</DialogTitle>
          <DialogDescription>{linkGroupEffect(zone.name)}</DialogDescription>
        </DialogHeader>
        <Input aria-label="Buscar grupo" placeholder="Buscar pelo nome do grupo" value={search} onChange={(e) => setSearch(e.target.value)} />
        <ul className="max-h-[55vh] divide-y divide-[#f0f0f0] overflow-y-auto">
          {rows.map((g) => {
            const current = zoneName(detail.groups.find((x) => x.id === g.id)?.zoneId ?? g.zoneId ?? null);
            return (
              <li key={g.id} className="flex items-center gap-2 py-2 text-sm">
                <span className="flex-1">
                  {g.name}
                  {current && <span className="ml-1 text-[11px] text-[#737373]">(hoje na zona {current})</span>}
                </span>
                <Button size="sm" variant="outline" disabled={set.isPending || g.zoneId === zone.id || !g.groupJid} onClick={() => link(g)}>
                  Ligar
                </Button>
              </li>
            );
          })}
          {rows.length === 0 && <li className="py-2 text-sm text-[#737373]">Nenhum grupo encontrado.</li>}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={set.isPending}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
