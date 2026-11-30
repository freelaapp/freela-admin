"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { useUpdateCityZoneSettings } from "@/modules/admin/application/use-city-zones";
import {
  LEGACY_MODE_LABELS,
  settingsToForm,
  stagesSummary,
  toggleZonesWarning,
  validateZoneSettings,
  type ZoneSettingsForm,
} from "@/modules/admin/application/city-zones-presentation";
import type { CitySettings, LegacyCityGroupsMode } from "@/modules/admin/infrastructure/city-zones-api";

/** Liga/desliga as zonas da cidade (com aviso do que muda) e edita os parâmetros do escalonamento. */
export function ZoneSettingsCard({ settings, credit }: { settings: CitySettings; credit: string | null }) {
  const update = useUpdateCityZoneSettings();
  const [form, setForm] = useState<ZoneSettingsForm>(() => settingsToForm(settings));
  const [errors, setErrors] = useState<string[]>([]);
  const [confirmToggle, setConfirmToggle] = useState(false);

  // Recarrega o formulário quando a cidade muda ou depois de salvar.
  useEffect(() => setForm(settingsToForm(settings)), [settings]);

  const save = async () => {
    const { patch, errors: errs } = validateZoneSettings(form);
    setErrors(errs);
    if (!patch) return;
    try {
      await update.mutateAsync({ cityIbgeCode: settings.cityIbgeCode, patch });
      toast.success("Parâmetros salvos. Valem para as vagas publicadas daqui em diante.");
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível salvar os parâmetros."));
    }
  };

  const toggle = async () => {
    try {
      await update.mutateAsync({ cityIbgeCode: settings.cityIbgeCode, patch: { enabled: !settings.enabled } });
      toast.success(settings.enabled ? `Zonas de ${settings.cityName} desligadas.` : `Zonas de ${settings.cityName} ligadas.`);
      setConfirmToggle(false);
    } catch (err) {
      // 400 com ZONE_CITY_WITHOUT_ZONES / ZONE_CITY_WITHOUT_POLYGONS traz a explicação em português.
      toast.error(getAxiosErrorMessage(err, "Não foi possível mudar as zonas desta cidade."));
      setConfirmToggle(false);
    }
  };

  const field = (id: string, label: string, hint: string, key: keyof Omit<ZoneSettingsForm, "legacyCityGroupsMode">) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="decimal" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      <p className="text-[11px] text-[#737373]">{hint}</p>
    </div>
  );

  return (
    <section className="space-y-4 rounded-xl border border-[#e5e5e5] bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="flex-1 text-base font-semibold text-[#1d1d1b]">
          Zonas de {settings.cityName} {settings.uf}
        </h3>
        <Badge variant={settings.enabled ? "success" : "muted"}>{settings.enabled ? "Ligadas" : "Desligadas"}</Badge>
        <Switch
          checked={settings.enabled}
          onCheckedChange={() => setConfirmToggle(true)}
          aria-label={`${settings.enabled ? "Desligar" : "Ligar"} as zonas de ${settings.cityName}`}
          disabled={update.isPending}
        />
      </div>
      <p className="text-[13px] text-[#525252]">
        {settings.enabled
          ? "A vaga vai primeiro aos grupos da zona dela e, se ninguém pegar, abre para as zonas vizinhas e depois para a cidade toda."
          : "Desligadas: toda vaga da cidade vai para os grupos da cidade toda de uma vez, como antes."}
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {field("zone-border", "Faixa de divisa (km)", "Vaga a menos de N km da divisa também vai aos grupos da zona do lado. De 0 a 3 km.", "borderKm")}
        {field("zone-esc", "Zonas vizinhas depois de (min)", "Minutos depois da publicação para a vaga chegar às zonas vizinhas, se seguir aberta e sem candidato. De 1 a 60.", "escalationMinutes")}
        {field("zone-city", "Cidade toda depois de (min)", "Minutos depois da publicação para o resto da cidade. Tem de ser maior que o das vizinhas. De 2 a 90.", "cityWideMinutes")}
        {field("zone-lead", "Vaga em cima da hora (min)", "Vaga que começa em menos de N minutos sai para todos de uma vez, sem esperar. De 0 a 1440.", "minLeadMinutes")}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="zone-legacy">Grupos antigos da cidade (os “Vagas Freela {settings.cityName} {settings.uf} #N”)</Label>
        <NativeSelect
          id="zone-legacy"
          value={form.legacyCityGroupsMode}
          onChange={(e) => setForm({ ...form, legacyCityGroupsMode: e.target.value as LegacyCityGroupsMode })}
        >
          {(Object.keys(LEGACY_MODE_LABELS) as LegacyCityGroupsMode[]).map((m) => (
            <option key={m} value={m}>
              {LEGACY_MODE_LABELS[m]}
            </option>
          ))}
        </NativeSelect>
        <p className="text-[11px] text-[#737373]">
          Comece com “como hoje”. Só mude para “última etapa” quando os grupos de zona já tiverem gente.
        </p>
      </div>

      <ul className="list-disc space-y-0.5 pl-5 text-[12px] text-[#525252]">
        {stagesSummary({ ...settings, ...(validateZoneSettings(form).patch ?? {}) } as CitySettings).map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      {errors.length > 0 && (
        <ul role="alert" className="list-disc space-y-0.5 rounded-lg bg-red-50 py-2 pl-7 pr-3 text-[12px] text-red-700">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="flex justify-end">
        <Button onClick={save} disabled={update.isPending} className="bg-[#eca826] text-white hover:bg-[#d8961f]">
          {update.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Salvar parâmetros"}
        </Button>
      </div>
      {credit && <p className="text-[11px] text-[#737373]">{credit}</p>}

      {confirmToggle && (
        <Dialog open onOpenChange={(v) => { if (!v && !update.isPending) setConfirmToggle(false); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {settings.enabled ? "Desligar" : "Ligar"} as zonas de {settings.cityName}?
              </DialogTitle>
              <DialogDescription>Veja o que muda antes de confirmar.</DialogDescription>
            </DialogHeader>
            <ul className="max-h-[55vh] list-disc space-y-1.5 overflow-y-auto pl-5 text-sm text-[#525252]">
              {toggleZonesWarning(settings.cityName, !settings.enabled, settings).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirmToggle(false)} disabled={update.isPending}>
                Cancelar
              </Button>
              <Button onClick={toggle} disabled={update.isPending} className="bg-[#eca826] text-white hover:bg-[#d8961f]">
                {update.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : settings.enabled ? "Desligar" : "Ligar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
