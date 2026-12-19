import { describe, expect, it } from "vitest";
import {
  clockLabel,
  serviceMs,
  shiftOf,
  toInstant,
  toWall,
  wallNowMs,
} from "./vacancy-clock";
import { formatVacancyTime } from "./date.utils";

// Manaus 18:00 digitado: gravado como 18:00-03:00 = 21:00Z; o instante real é 22:00Z.
const WALL = "2026-12-19T21:00:00.000Z";
const CHEGOU = "2026-12-19T22:05:00.000Z";

describe("vacancy-clock", () => {
  it("Manaus: o instante sai no relógio da vaga", () => {
    expect(formatVacancyTime(WALL)).toBe("18:00");
    expect(formatVacancyTime(CHEGOU)).toBe("19:05");
    expect(formatVacancyTime(toWall(CHEGOU, 60))).toBe("18:05");
    expect(formatVacancyTime(toWall(CHEGOU, { tzShiftMinutes: 60 }))).toBe("18:05");
  });

  it("parede + desloc. = instante, e a volta fecha", () => {
    expect(toInstant(WALL, 60)).toBe("2026-12-19T22:00:00.000Z");
    expect(toInstant(toWall(CHEGOU, 60), 60)).toBe(CHEGOU);
    expect(serviceMs(WALL, 60)).toBe(Date.parse("2026-12-19T22:00:00Z"));
    expect(wallNowMs(60, Date.parse(CHEGOU))).toBe(Date.parse("2026-12-19T21:05:00Z"));
  });

  it("Acre e Noronha", () => {
    expect(toWall(CHEGOU, 120)).toBe("2026-12-19T20:05:00.000Z");
    expect(toWall(CHEGOU, -60)).toBe("2026-12-19T23:05:00.000Z");
  });

  it.each([0, null, undefined, {}, { tzShiftMinutes: undefined }, { tzShiftMinutes: null }])(
    "Brasília (%j) devolve o mesmo valor",
    (shift) => {
      expect(shiftOf(shift as never)).toBe(0);
      expect(toWall(CHEGOU, shift as never)).toBe(CHEGOU);
      expect(toInstant(WALL, shift as never)).toBe(WALL);
      expect(serviceMs(WALL, shift as never)).toBe(Date.parse(WALL));
      expect(wallNowMs(shift as never, 123)).toBe(123);
      expect(clockLabel(shift as never)).toBeNull();
    },
  );

  it("só rotula quando o desloc. não é 0", () => {
    expect(clockLabel(60)).toBe("horário da cidade da vaga");
    expect(clockLabel({ tzShiftMinutes: -60 })).toBe("horário da cidade da vaga");
  });

  it("vazio e ilegível passam sem quebrar", () => {
    expect(toWall(null, 60)).toBeNull();
    expect(toWall("", 60)).toBeNull();
    expect(toWall("lixo", 60)).toBe("lixo");
    expect(Number.isNaN(serviceMs(null, 60))).toBe(true);
  });
});
