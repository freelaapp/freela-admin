"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/modules/auth/application/use-auth";
import { usePinContractorLocation } from "@/modules/admin/application/use-address-review";
import {
  CITY_NOT_RECOGNIZED_TEXT,
  PIN_CONFIRM_DISTANCE_METERS,
  PIN_REASON_ERROR,
  PIN_REASON_MAX,
  PIN_REASON_MIN,
  PIN_WARNING,
  coordsText,
  distanceMeters,
  levelLabel,
  parseLatLng,
  pinErrorText,
  pinReason,
  pinResultView,
  pinStart,
  vacanciesStillWithout,
  type LatLng,
} from "@/modules/admin/application/address-review-presentation";
import { distanceLabel } from "@/modules/admin/application/start-location-presentation";
import type {
  ContractorLocationView,
  PinContractorLocationResult,
} from "@/modules/admin/infrastructure/address-review-api";
import { VacanciesStillWithoutList } from "@/app/(auth)/empresas/_components/location-save-result";
import { PinMap } from "./pin-map";

/** A empresa a fixar (da lista, ou do resultado do "Editar Empresa"). */
export interface PinTarget {
  contractorId: string;
  companyName: string | null;
  /** Texto do endereço do cadastro (só para conferir). */
  addressText: string | null;
  location: ContractorLocationView;
  /** Cidade do cadastro reconhecida (lista do IBGE); nulo = não sabemos, a API confere. */
  cityRecognized: boolean | null;
}

type Step = "edit" | "confirm" | "done";

/**
 * "Fixar no mapa" (lote de 01/12, item 7; só ADMIN e SUPER_ADMIN): o mapa com o pino para
 * arrastar, o motivo obrigatório, o aviso de que o local fixado passa a valer para o início
 * automático e para o pagamento, a confirmação (com a distância do local de hoje; acima de 2 km,
 * uma marca a mais) e o resultado com o registro de quem fixou. Nada é enviado antes do
 * "Confirmar e fixar no mapa".
 */
export function PinLocationDialog({ target, onClose }: { target: PinTarget; onClose: () => void }) {
  const pin = usePinContractorLocation();
  const { user } = useAuth();
  const start = useMemo(() => pinStart(target.location), [target.location]);
  const oldPoint = start.hasOld ? start.point : null;

  const [step, setStep] = useState<Step>("edit");
  const [point, setPoint] = useState<LatLng>(start.point);
  const [moved, setMoved] = useState(false);
  const [coordsRaw, setCoordsRaw] = useState("");
  const [coordsError, setCoordsError] = useState<string | null>(null);
  const [rawReason, setRawReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [farConfirmed, setFarConfirmed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const [result, setResult] = useState<PinContractorLocationResult | null>(null);

  const distance = oldPoint ? distanceMeters(oldPoint, point) : null;
  const far = distance != null && distance > PIN_CONFIRM_DISTANCE_METERS;
  const { reason, valid } = pinReason(rawReason);
  const cityBlocked = target.cityRecognized === false;
  const who = user?.name?.trim() || "você";
  const company = target.companyName || "Empresa";

  function move(p: LatLng) {
    setPoint(p);
    setMoved(true);
    setFarConfirmed(false);
    setFormError(null);
  }

  function applyCoords() {
    const p = parseLatLng(coordsRaw);
    if (!p) {
      setCoordsError("Não entendemos. Cole assim: -23.55052, -46.63331 (latitude, longitude).");
      return;
    }
    setCoordsError(null);
    move(p);
  }

  function goConfirm() {
    if (cityBlocked) return;
    if (!moved) {
      setFormError(
        "Mova o pino até a porta da empresa antes de continuar: arraste o pino, toque no lugar certo do mapa ou cole a latitude e a longitude.",
      );
      return;
    }
    if (!valid) {
      setReasonError(PIN_REASON_ERROR);
      return;
    }
    if (far && !farConfirmed) {
      setFormError(
        `Confirme a distância: o novo local fica a ${distanceLabel(distance ?? 0)} do local de hoje.`,
      );
      return;
    }
    setFormError(null);
    setStep("confirm");
  }

  async function submit() {
    if (pin.isPending || stopped) return;
    setFormError(null);
    try {
      const r = await pin.mutateAsync({
        contractorId: target.contractorId,
        body: { latitude: point.latitude, longitude: point.longitude, reason },
      });
      setResult(r);
      setStep("done");
      toast.success("Local fixado no mapa.");
    } catch (err) {
      const e = pinErrorText(err);
      if (e.field === "reason") {
        setReasonError(e.text);
        setStep("edit");
        return;
      }
      setFormError(e.text);
      if (e.stop) setStopped(true);
      else setStep("edit");
    }
  }

  const closeIfIdle = () => {
    if (!pin.isPending) onClose();
  };

  const resultView = result ? pinResultView(result, who) : null;

  return (
    <Dialog open onOpenChange={(open) => !open && closeIfIdle()} className="sm:max-w-2xl">
      <DialogContent role="dialog" aria-label="Fixar no mapa">
        <DialogClose onClick={closeIfIdle} />
        <DialogHeader>
          <DialogTitle>Fixar no mapa</DialogTitle>
          <DialogDescription>
            {company}
            {target.addressText ? ` · ${target.addressText}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1" data-testid="fixar-corpo">
          {step === "edit" && (
            <>
              <div
                role="note"
                className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>{PIN_WARNING}</p>
              </div>
              {cityBlocked && (
                <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {CITY_NOT_RECOGNIZED_TEXT}
                </p>
              )}
              <p className="text-xs text-[#737373]">{start.note}</p>
              <PinMap start={start.point} zoom={start.zoom} point={point} oldPoint={oldPoint} onMove={move} />
              <ul className="space-y-0.5 text-xs text-[#1d1d1b]" data-testid="fixar-numeros">
                <li>Local de hoje: {levelLabel(target.location)}</li>
                <li>
                  Local novo:{" "}
                  {moved ? coordsText(point) : "o pino ainda não saiu do lugar"}
                </li>
                {moved && distance != null && (
                  <li>
                    Distância do local de hoje até o novo: {distanceLabel(distance)} (em linha reta, calculada aqui
                    pelas duas posições no mapa)
                  </li>
                )}
              </ul>

              <div className="space-y-1">
                <label htmlFor="fixar-coordenadas" className="block text-xs font-semibold text-[#1d1d1b]">
                  Ou cole a latitude e a longitude (ex.: do Google Maps)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="fixar-coordenadas"
                    inputMode="decimal"
                    placeholder="-23.55052, -46.63331"
                    value={coordsRaw}
                    onChange={(e) => {
                      setCoordsRaw(e.target.value);
                      if (coordsError) setCoordsError(null);
                    }}
                    aria-invalid={coordsError ? true : undefined}
                    className="min-h-11 w-full rounded-md border border-[#e5e5e5] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#eca826]/30 sm:min-h-9"
                  />
                  <Button type="button" variant="outline" className="min-h-11 sm:min-h-0" onClick={applyCoords}>
                    Levar o pino
                  </Button>
                </div>
                {coordsError && (
                  <p role="alert" className="text-xs text-red-600">
                    {coordsError}
                  </p>
                )}
              </div>

              {moved && far && (
                <label className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4"
                    checked={farConfirmed}
                    onChange={(e) => {
                      setFarConfirmed(e.target.checked);
                      setFormError(null);
                    }}
                  />
                  <span>
                    O novo local fica a {distanceLabel(distance ?? 0)} do local de hoje (mais de{" "}
                    {distanceLabel(PIN_CONFIRM_DISTANCE_METERS)}). Confirmo que é aí mesmo.
                  </span>
                </label>
              )}

              <div>
                <label htmlFor="fixar-motivo" className="mb-1 block text-xs font-semibold text-[#1d1d1b]">
                  Motivo (obrigatório)
                </label>
                <textarea
                  id="fixar-motivo"
                  rows={3}
                  maxLength={PIN_REASON_MAX}
                  value={rawReason}
                  onChange={(e) => {
                    setRawReason(e.target.value);
                    if (reasonError) setReasonError(null);
                  }}
                  aria-invalid={reasonError ? true : undefined}
                  aria-describedby="fixar-motivo-ajuda"
                  className="w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
                />
                <p id="fixar-motivo-ajuda" className="mt-1 text-[11px] text-[#737373]">
                  Ex.: liguei para a empresa, a entrada é pela rua de trás do shopping. De {PIN_REASON_MIN} a{" "}
                  {PIN_REASON_MAX} letras ({reason.length} agora). Fica registrado com o seu nome e a hora.
                </p>
                {reasonError && (
                  <p role="alert" className="mt-1 text-xs text-red-600">
                    {reasonError}
                  </p>
                )}
              </div>
            </>
          )}

          {step === "confirm" && (
            <div className="space-y-3 text-sm text-[#1d1d1b]" data-testid="fixar-confirmacao">
              <p className="font-semibold">Confira antes de fixar:</p>
              <ul className="list-disc space-y-1 pl-5 text-xs">
                <li>Empresa: {company}</li>
                <li>Local de hoje: {levelLabel(target.location)}</li>
                <li>Local novo: {coordsText(point)} (passa a ser “Endereço exato (fixado no mapa pelo Admin)”)</li>
                {distance != null && <li>Distância do local de hoje até o novo: {distanceLabel(distance)}</li>}
                <li>Motivo: “{reason}”</li>
                <li>Fica registrado com o seu nome ({who}), a data, a hora, o local de antes e o novo.</li>
              </ul>
              <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                {PIN_WARNING}
              </p>
            </div>
          )}

          {step === "done" && resultView && result && (
            <div className="space-y-3" data-testid="fixar-resultado">
              <div
                role="status"
                className="flex items-start gap-2 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-900"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">{resultView.headline}</p>
                  <p>{resultView.before}</p>
                  <p>{resultView.after}</p>
                  <p>{resultView.moved}</p>
                </div>
              </div>
              <p className="text-xs text-[#1d1d1b]">{resultView.record}</p>
              {resultView.vacancies && (
                <div className="space-y-1 text-sm text-[#1d1d1b]">
                  <p className="font-medium">{resultView.vacancies}</p>
                  {resultView.vacanciesDetail && (
                    <p className="text-xs text-[#737373]">{resultView.vacanciesDetail}</p>
                  )}
                </div>
              )}
              <VacanciesStillWithoutList
                items={vacanciesStillWithout(result.upcomingVacancies)}
                truncated={result.upcomingVacancies?.truncated ?? false}
              />
            </div>
          )}
        </div>

        {formError && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-700">
            {formError}
          </p>
        )}

        <DialogFooter className="flex-col gap-2 sm:flex-row">
          {step === "edit" && (
            <>
              <Button variant="outline" className="min-h-11 sm:min-h-0" onClick={closeIfIdle}>
                Cancelar
              </Button>
              <Button className="min-h-11 sm:min-h-0" onClick={goConfirm} disabled={cityBlocked}>
                Continuar
              </Button>
            </>
          )}
          {step === "confirm" && (
            <>
              <Button
                variant="outline"
                className="min-h-11 sm:min-h-0"
                onClick={() => (stopped ? onClose() : setStep("edit"))}
                disabled={pin.isPending}
              >
                {stopped ? "Fechar" : "Voltar"}
              </Button>
              {!stopped && (
                <Button className="min-h-11 sm:min-h-0" onClick={submit} disabled={pin.isPending}>
                  {pin.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Confirmar e fixar no mapa
                </Button>
              )}
            </>
          )}
          {step === "done" && (
            <Button className="min-h-11 sm:min-h-0" onClick={onClose}>
              Fechar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
