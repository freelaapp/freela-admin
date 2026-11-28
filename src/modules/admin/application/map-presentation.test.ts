import { describe, expect, it } from "vitest";
import { brtTime, buildMessage, formatKm, todayBrt } from "./map-presentation";
import type { MapPerson, MapVacancy } from "../infrastructure/map-api";

const p = { name: "Ana Souza", distanceKm: 3.24, distanceApprox: false, role: "NEARBY" } as MapPerson;
const v = { title: "Garçom", startTime: "2026-11-28T22:30:00Z", neighborhood: "Centro", city: "Valinhos" } as MapVacancy;

describe("map-presentation", () => {
  it("monta a mensagem pronta", () => {
    expect(buildMessage(p, v)).toBe("Oi Ana, temos uma vaga de Garçom hoje às 19:30 em Centro, a 3,2 km de você. Topa?");
  });
  it("omite o km quando não há distância", () => {
    expect(buildMessage({ ...p, distanceKm: null }, v)).not.toContain("km");
  });
  it("formata km e marca aproximado", () => {
    expect(formatKm({ distanceKm: 2, distanceApprox: true })).toBe("~2,0 km (aprox.)");
    expect(formatKm({ distanceKm: null, distanceApprox: false })).toBe("distância indisponível");
  });
  it("usa o horário de Brasília", () => {
    expect(brtTime("2026-11-28T02:10:00Z")).toBe("23:10");
    expect(todayBrt(new Date("2026-11-28T02:10:00Z"))).toBe("2026-11-27");
  });
});
