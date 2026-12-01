"use client";

import { CheckCircle2, AlertTriangle } from "lucide-react";
import {
  saveLocationResult,
  startLabel,
  vacanciesStillWithout,
  vacancyStatusText,
} from "@/modules/admin/application/address-review-presentation";
import type {
  ContractorSaveLocation,
  UpcomingVacancyItem,
} from "@/modules/admin/infrastructure/address-review-api";

/** Vagas próximas que seguem sem início automático, cada uma com o motivo (o rótulo da API). */
export function VacanciesStillWithoutList({
  items,
  truncated = false,
}: {
  items: UpcomingVacancyItem[];
  truncated?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs font-semibold text-[#1d1d1b]">Vagas próximas que seguem sem início automático:</p>
      <ul className="space-y-1" data-testid="vagas-sem-inicio">
        {items.map((v) => (
          <li key={v.id} className="rounded-md border border-[#e5e5e5] bg-white p-2 text-xs text-[#1d1d1b]">
            <p className="font-medium break-words">
              {v.title}
              {startLabel(v.startTime) ? ` · ${startLabel(v.startTime)}` : ""}
            </p>
            <p className="text-[#737373]">
              {vacancyStatusText(v)} · {v.place.label}
            </p>
          </li>
        ))}
      </ul>
      {truncated && (
        <p className="text-[11px] text-[#737373]">A lista mostra só as 50 primeiras vagas (as de início mais cedo).</p>
      )}
    </div>
  );
}

/**
 * O resultado do "Salvar alterações" do "Editar Empresa" quando a API manda o `location` (chave
 * `ADMIN_ADDRESS_FIX_ENABLED`): antes e depois do local no mapa, o que fazer se ainda não é o
 * endereço exato e as vagas próximas. Sem o `location`, nada disto aparece (a tela de hoje).
 */
export function LocationSaveResult({
  location,
  extra,
}: {
  location: ContractorSaveLocation;
  /** Ação a mais quando o local não é exato (ex.: "Fixar no mapa" ou o link da página). */
  extra?: React.ReactNode;
}) {
  const view = saveLocationResult(location);
  const still = vacanciesStillWithout(location.upcomingVacancies);
  const ok = view.tone === "ok";
  return (
    <div className="space-y-3" data-testid="resultado-local">
      <div
        role="status"
        className={`flex items-start gap-2 rounded-md border p-3 text-sm ${
          ok ? "border-green-200 bg-green-50 text-green-900" : "border-amber-200 bg-amber-50 text-amber-900"
        }`}
      >
        {ok ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <div className="space-y-1">
          <p className="font-semibold">{view.headline}</p>
          <p>{view.before}</p>
          <p>{view.after}</p>
          {view.nextStep && <p>{view.nextStep}</p>}
        </div>
      </div>
      {view.vacancies && (
        <div className="space-y-1 text-sm text-[#1d1d1b]">
          <p className="font-medium">{view.vacancies}</p>
          {view.vacanciesDetail && <p className="text-xs text-[#737373]">{view.vacanciesDetail}</p>}
        </div>
      )}
      <VacanciesStillWithoutList items={still} truncated={location.upcomingVacancies?.truncated ?? false} />
      {!ok && extra}
    </div>
  );
}
