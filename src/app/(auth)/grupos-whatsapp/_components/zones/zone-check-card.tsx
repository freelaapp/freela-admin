"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { fetchVacancyZonePreview, fetchZoneLookup } from "@/modules/admin/application/use-city-zones";
import {
  LOOKUP_BASIS_LABELS,
  parseCoordinate,
  stageDelayText,
  stageLabel,
} from "@/modules/admin/application/city-zones-presentation";
import type { CitySettings, VacancyZonePreview, ZoneLookupResult } from "@/modules/admin/infrastructure/city-zones-api";

/** Conferência "onde cai": por endereço (ponto no mapa) e por vaga (prévia do disparo). */
export function ZoneCheckCard({ settings }: { settings: CitySettings }) {
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [precision, setPrecision] = useState<"ADDRESS" | "APPROXIMATE" | "CITY">("ADDRESS");
  const [lookup, setLookup] = useState<ZoneLookupResult | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);

  const [vacancyId, setVacancyId] = useState("");
  const [preview, setPreview] = useState<VacancyZonePreview | null | undefined>(undefined);
  const [previewBusy, setPreviewBusy] = useState(false);

  const checkAddress = async () => {
    const latitude = parseCoordinate(lat, "lat");
    const longitude = parseCoordinate(lng, "lng");
    if (latitude === null || longitude === null) {
      toast.error("Informe latitude e longitude válidas (ex.: -23,5505 e -46,6333).");
      return;
    }
    setLookupBusy(true);
    try {
      setLookup(
        await fetchZoneLookup({
          city: settings.cityName,
          uf: settings.uf,
          latitude,
          longitude,
          precision,
          ...(neighborhood.trim() ? { neighborhood: neighborhood.trim() } : {}),
        }),
      );
    } catch (err) {
      setLookup(null);
      toast.error(getAxiosErrorMessage(err, "Não foi possível conferir o endereço."));
    } finally {
      setLookupBusy(false);
    }
  };

  const checkVacancy = async () => {
    const id = vacancyId.trim();
    if (!id) {
      toast.error("Informe o código (id) da vaga.");
      return;
    }
    setPreviewBusy(true);
    try {
      setPreview(await fetchVacancyZonePreview(id));
    } catch (err) {
      setPreview(undefined);
      toast.error(getAxiosErrorMessage(err, "Não foi possível conferir a vaga."));
    } finally {
      setPreviewBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-xl border border-[#e5e5e5] bg-white p-4">
      <div>
        <h3 className="text-base font-semibold text-[#1d1d1b]">Onde cai?</h3>
        <p className="text-[13px] text-[#525252]">Confira em que zona de {settings.cityName} um endereço ou uma vaga cai, sem enviar nada.</p>
      </div>

      <div className="space-y-3">
        <h4 className="text-sm font-medium text-[#1d1d1b]">Por endereço (ponto no mapa)</h4>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="zc-lat">Latitude</Label>
            <Input id="zc-lat" value={lat} inputMode="decimal" placeholder="-23,5505" onChange={(e) => setLat(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="zc-lng">Longitude</Label>
            <Input id="zc-lng" value={lng} inputMode="decimal" placeholder="-46,6333" onChange={(e) => setLng(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="zc-nb">Bairro (opcional)</Label>
            <Input id="zc-nb" value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="zc-prec">Precisão do ponto</Label>
            <NativeSelect id="zc-prec" value={precision} onChange={(e) => setPrecision(e.target.value as typeof precision)}>
              <option value="ADDRESS">Endereço exato</option>
              <option value="APPROXIMATE">Aproximado (rua ou bairro)</option>
              <option value="CITY">Só a cidade (não define zona)</option>
            </NativeSelect>
          </div>
        </div>
        <Button variant="outline" onClick={checkAddress} disabled={lookupBusy}>
          {lookupBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Conferir endereço"}
        </Button>
        {lookup && (
          <div className="rounded-lg bg-[#f7f7f7] px-3 py-2 text-sm" role="status">
            <p>
              Zona: <span className="font-semibold">{lookup.zone?.name ?? "nenhuma (cidade toda)"}</span>
            </p>
            {lookup.nearZones.length > 0 && (
              <p>Na faixa de divisa também: {lookup.nearZones.map((z) => z.name).join(", ")}.</p>
            )}
            <p className="text-[12px] text-[#525252]">{LOOKUP_BASIS_LABELS[lookup.basis]}</p>
            {!lookup.cityEnabled && (
              <p className="text-[12px] text-amber-700">As zonas desta cidade estão desligadas: a vaga ainda vai à cidade toda.</p>
            )}
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-[#f0f0f0] pt-3">
        <h4 className="text-sm font-medium text-[#1d1d1b]">Por vaga</h4>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[14rem] flex-1 space-y-1.5">
            <Label htmlFor="zc-vac">Código (id) da vaga</Label>
            <Input id="zc-vac" value={vacancyId} onChange={(e) => setVacancyId(e.target.value)} />
          </div>
          <Button variant="outline" onClick={checkVacancy} disabled={previewBusy}>
            {previewBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Conferir vaga"}
          </Button>
        </div>
        {preview === null && (
          <p className="rounded-lg bg-[#f7f7f7] px-3 py-2 text-sm text-[#525252]" role="status">
            Sem zona na prévia desta vaga (chave ou cidade desligada, prévia indisponível agora, ou a vaga já saiu): ela vai para a cidade toda.
          </p>
        )}
        {preview && (
          <div className="space-y-1 rounded-lg bg-[#f7f7f7] px-3 py-2 text-sm" role="status">
            <p>
              Zona da vaga: <span className="font-semibold">{preview.zoneName ?? "nenhuma (cidade toda)"}</span>
              {preview.nearZoneNames.length > 0 && ` · na divisa com ${preview.nearZoneNames.join(", ")}`}
            </p>
            {preview.skippedEscalation && <p>Vaga em cima da hora: sai para todos de uma vez.</p>}
            <ul className="list-disc pl-5 text-[13px]">
              {preview.stageDelays.map((s) => (
                <li key={s.stage}>
                  {stageLabel(s.stage)}: {stageDelayText(s.delayMinutes, s.groups)}
                </li>
              ))}
            </ul>
            {preview.alerts.map((a) => (
              <p key={a} className="text-[12px] text-amber-700">
                {a}
              </p>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
