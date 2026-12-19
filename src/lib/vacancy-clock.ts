/**
 * Relógio da vaga. `startTime`/`endTime` e os demais campos de parede da API são a hora digitada na
 * cidade da vaga, gravada em -03:00; todo o resto com hora é INSTANTE. `tzShiftMinutes` (Manaus 60,
 * Acre 120, Noronha -60, Brasília 0): instante = parede + desloc.; parede = instante - desloc.
 * Desloc. 0, nulo ou ausente devolve o mesmo valor (site que sobe antes da API, vaga de Brasília).
 */

export type VacancyShift = { tzShiftMinutes?: number | null } | number | null | undefined;

const MINUTE = 60_000;

export function shiftOf(shift: VacancyShift): number {
  const n = typeof shift === "number" ? shift : shift?.tzShiftMinutes;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

/** Instante → parede da cidade da vaga, para mostrar com os formatadores de Brasília. */
export function toWall(instant: string, shift: VacancyShift): string;
export function toWall(instant: string | null | undefined, shift: VacancyShift): string | null;
export function toWall(instant: string | null | undefined, shift: VacancyShift): string | null {
  return move(instant, -shiftOf(shift));
}

/** Parede → instante, para comparar `startTime`/`endTime` com o relógio ou enviar um horário. */
export function toInstant(wall: string, shift: VacancyShift): string;
export function toInstant(wall: string | null | undefined, shift: VacancyShift): string | null;
export function toInstant(wall: string | null | undefined, shift: VacancyShift): string | null {
  return move(wall, shiftOf(shift));
}

function move(value: string | null | undefined, minutes: number): string | null {
  if (!value) return null;
  if (minutes === 0) return value;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? value : new Date(ms + minutes * MINUTE).toISOString();
}

/** Milissegundos do instante em que o serviço começa/termina (parede + desloc.), `NaN` se ilegível. */
export function serviceMs(wall: string | null | undefined, shift: VacancyShift): number {
  return wall ? Date.parse(wall) + shiftOf(shift) * MINUTE : Number.NaN;
}

/** O "agora" na parede da vaga, para comparar com `startTime`/`endTime` e para saber o "hoje" de lá. */
export function wallNowMs(shift: VacancyShift, now: number = Date.now()): number {
  return now - shiftOf(shift) * MINUTE;
}

export const VACANCY_CLOCK_LABEL = "horário da cidade da vaga";

/** Rótulo curto quando o relógio da vaga difere do de Brasília; `null` com desloc. 0. */
export function clockLabel(shift: VacancyShift): string | null {
  return shiftOf(shift) === 0 ? null : VACANCY_CLOCK_LABEL;
}
