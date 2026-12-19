"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import { formatInstantDate, formatInstantDateTime, formatVacancyTime } from "./date.utils";
import { clockLabel, toWall, wallNowMs } from "./vacancy-clock";

/**
 * O relógio da vaga aberta na tela. Dentro do provedor, `time`/`date`/`dateTime` recebem um INSTANTE e
 * o mostram na hora da cidade da vaga; fora dele (ou com desloc. 0) saem em Brasília, como antes.
 */
const ShiftContext = createContext(0);

export function VacancyClockProvider({
  tzShiftMinutes,
  children,
}: {
  tzShiftMinutes?: number | null;
  children: ReactNode;
}) {
  return <ShiftContext.Provider value={tzShiftMinutes ?? 0}>{children}</ShiftContext.Provider>;
}

export function useVacancyShift(): number {
  return useContext(ShiftContext);
}

export function useVacancyClock() {
  const shift = useVacancyShift();
  return useMemo(
    () => ({
      shift,
      label: clockLabel(shift),
      time: (instant: string) => formatVacancyTime(toWall(instant, shift)),
      date: (instant: string) => formatInstantDate(toWall(instant, shift)),
      dateTime: (instant: string) => formatInstantDateTime(toWall(instant, shift)),
      now: () => wallNowMs(shift),
    }),
    [shift],
  );
}

/**
 * "horário da cidade da vaga", só quando o relógio dela difere do de Brasília. Fora de um provedor
 * (listas), passe o `tzShiftMinutes` da própria vaga.
 */
export function VacancyClockNote({
  className,
  tzShiftMinutes,
}: {
  className?: string;
  tzShiftMinutes?: number | null;
}) {
  const fromContext = useVacancyShift();
  const label = clockLabel(tzShiftMinutes ?? fromContext);
  if (!label) return null;
  return (
    <span data-testid="vacancy-clock-note" className={className ?? "text-[11px] text-[#737373]"}>
      {label}
    </span>
  );
}
