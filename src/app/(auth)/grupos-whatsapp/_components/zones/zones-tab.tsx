"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { useCityZonesDetail, useSetAlternativeDivision, useSetNeighbor } from "@/modules/admin/application/use-city-zones";
import type { CityZonesDetail, CityZonesListItem } from "@/modules/admin/infrastructure/city-zones-api";
import type { AdminGroupView } from "@/modules/admin/infrastructure/whatsapp-groups-api";
import { ZoneCheckCard } from "./zone-check-card";
import { ZoneList } from "./zone-list";
import { ZoneSettingsCard } from "./zone-settings-card";

/** Aba "Zonas": só é montada quando a API informa `featureEnabled` (chave CITY_ZONES_ENABLED). */
export function ZonesTab({ cities, groups }: { cities: CityZonesListItem[]; groups: AdminGroupView[] }) {
  const withZones = useMemo(() => cities.filter((c) => c.zones > 0), [cities]);
  const [city, setCity] = useState(withZones[0]?.cityIbgeCode ?? "");
  useEffect(() => {
    if (!withZones.some((c) => c.cityIbgeCode === city)) setCity(withZones[0]?.cityIbgeCode ?? "");
  }, [withZones, city]);
  const query = useCityZonesDetail(city);

  if (withZones.length === 0) {
    return <p className="text-sm text-[#737373]">Nenhuma cidade tem zonas cadastradas ainda.</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="max-w-xs space-y-1.5">
        <label htmlFor="zones-city" className="text-sm font-medium text-[#1d1d1b]">
          Cidade
        </label>
        <NativeSelect id="zones-city" value={city} onChange={(e) => setCity(e.target.value)}>
          {withZones.map((c) => (
            <option key={c.cityIbgeCode} value={c.cityIbgeCode}>
              {c.cityName} {c.uf} ({c.enabled ? "ligada" : "desligada"})
            </option>
          ))}
        </NativeSelect>
      </div>
      {query.isLoading ? (
        <div className="flex h-[20vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#eca826]" />
        </div>
      ) : !query.data ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
          <span className="flex-1">Não foi possível carregar as zonas.</span>
          <Button size="sm" variant="outline" onClick={() => query.refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : (
        <ZonesBody detail={query.data} groups={groups} />
      )}
    </div>
  );
}

function ZonesBody({ detail, groups }: { detail: CityZonesDetail; groups: AdminGroupView[] }) {
  const a = detail.alerts;
  const alerts: string[] = [
    ...(a.zonesWithoutGroup.length
      ? [`Zonas sem nenhum grupo (a vaga delas iria só para a etapa seguinte): ${a.zonesWithoutGroup.map((z) => z.name).join(", ")}.`]
      : []),
    ...(a.groupsInInactiveZone.length
      ? [`Grupos ligados a uma zona desativada (não recebem vaga; religue em outra zona): ${a.groupsInInactiveZone.map((g) => g.name).join(", ")}.`]
      : []),
    ...(a.labeledGroupsWithoutZone.length
      ? [`Grupos com nome de zona mas sem zona ligada (não recebem vaga): ${a.labeledGroupsWithoutZone.map((g) => g.name).join(", ")}.`]
      : []),
    ...(a.unitsInInactiveZone.length ? [`${a.unitsInInactiveZone.length} distritos estão em zona desativada.`] : []),
    ...(a.unitsWithoutPolygon.length
      ? [`${a.unitsWithoutPolygon.length} distritos sem limite no mapa: vagas neles caem pelo bairro ou na cidade toda.`]
      : []),
  ];
  return (
    <>
      <ZoneSettingsCard settings={detail.settings} credit={detail.credit} />
      {alerts.length > 0 && (
        <ul className="list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 py-3 pl-8 pr-4 text-[13px] text-amber-800">
          {alerts.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      <ZoneList detail={detail} groups={groups} />
      <NeighborsCard detail={detail} />
      <AlternativeCard detail={detail} />
      <ZoneCheckCard settings={detail.settings} />
    </>
  );
}

function NeighborsCard({ detail }: { detail: CityZonesDetail }) {
  const set = useSetNeighbor();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const name = (id: string) => detail.zones.find((z) => z.id === id)?.name ?? id;
  const run = async (zoneAId: string, zoneBId: string, present: boolean) => {
    try {
      await set.mutateAsync({ zoneAId, zoneBId, present });
      toast.success(present ? "Zonas vizinhas ligadas." : "Zonas não são mais vizinhas.");
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível mudar as zonas vizinhas."));
    }
  };
  const active = detail.zones.filter((z) => z.active);
  return (
    <section className="space-y-3 rounded-xl border border-[#e5e5e5] bg-white p-4">
      <div>
        <h3 className="text-base font-semibold text-[#1d1d1b]">Zonas vizinhas</h3>
        <p className="text-[13px] text-[#525252]">
          Quem faz divisa recebe a vaga na etapa 2. O número é o tamanho da divisa em km (“manual” = incluída por você).
        </p>
      </div>
      <ul className="max-h-[40vh] divide-y divide-[#f0f0f0] overflow-y-auto">
        {detail.neighbors.map((n) => (
          <li key={`${n.zoneAId}-${n.zoneBId}`} className="flex items-center gap-2 py-1.5 text-sm">
            <span className="flex-1">
              {name(n.zoneAId)} e {name(n.zoneBId)}
              <span className="ml-1 text-[11px] text-[#737373]">
                {n.sharedBorderKm !== null ? `divisa de ${n.sharedBorderKm} km` : "sem medida"}
                {n.manual ? " · manual" : ""}
              </span>
            </span>
            <Button size="sm" variant="ghost" disabled={set.isPending} onClick={() => run(n.zoneAId, n.zoneBId, false)}>
              Tirar
            </Button>
          </li>
        ))}
        {detail.neighbors.length === 0 && <li className="py-2 text-sm text-[#737373]">Nenhum par de zonas vizinhas.</li>}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect aria-label="Primeira zona" className="w-40" value={a} onChange={(e) => setA(e.target.value)}>
          <option value="">Zona</option>
          {active.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Segunda zona" className="w-40" value={b} onChange={(e) => setB(e.target.value)}>
          <option value="">Zona</option>
          {active.filter((z) => z.id !== a).map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </NativeSelect>
        <Button size="sm" variant="outline" disabled={!a || !b || a === b || set.isPending} onClick={() => run(a, b, true)}>
          Juntar como vizinhas
        </Button>
      </div>
    </section>
  );
}

/** Divisão futura (SP: Sul 2 em Sul B e Sul C). Só aparece se a cidade tiver zonas-filha cadastradas. */
function AlternativeCard({ detail }: { detail: CityZonesDetail }) {
  const set = useSetAlternativeDivision();
  const [confirm, setConfirm] = useState(false);
  const children = detail.zones.filter((z) => z.parentCode !== null);
  if (children.length === 0) return null;
  const on = children.some((z) => z.active);
  const run = async () => {
    try {
      await set.mutateAsync({ cityIbgeCode: detail.settings.cityIbgeCode, enable: !on });
      toast.success(on ? "Divisão futura desligada." : "Divisão futura ligada. Religue os grupos da zona-mãe nas novas zonas.");
      setConfirm(false);
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível mudar a divisão."));
      setConfirm(false);
    }
  };
  return (
    <section className="space-y-2 rounded-xl border border-[#e5e5e5] bg-white p-4">
      <h3 className="text-base font-semibold text-[#1d1d1b]">Divisão futura de zonas grandes</h3>
      <p className="text-[13px] text-[#525252]">
        Zonas: {children.map((z) => z.name).join(", ")} ({on ? "ligada" : "desligada"}). Ligar divide a zona-mãe em duas; os grupos dela
        precisam ser religados (aparecem no aviso “grupos em zona desativada”).
      </p>
      {confirm ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{on ? "Desligar a divisão?" : "Ligar a divisão? Vale para as próximas vagas."}</span>
          <Button size="sm" onClick={run} disabled={set.isPending} className="bg-[#eca826] text-white hover:bg-[#d8961f]">
            Confirmar
          </Button>
          <Button size="sm" variant="outline" onClick={() => setConfirm(false)} disabled={set.isPending}>
            Cancelar
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setConfirm(true)}>
          {on ? "Desligar divisão" : "Ligar divisão"}
        </Button>
      )}
    </section>
  );
}
